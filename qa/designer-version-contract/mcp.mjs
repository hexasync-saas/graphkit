import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolveWorkflowDesignerMcpStdioEntrypoint } from '@beehexa/workflow-designer-mcp';

const expected = JSON.parse(await readFile(process.argv[2], 'utf8'));
const child = spawn(process.execPath, [process.argv[3] ?? resolveWorkflowDesignerMcpStdioEntrypoint()], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
let stderr = '';
child.stderr.on('data', bytes => { stderr += bytes; });
const pending = new Map();
let nextId = 0;
const lines = createInterface({ input: child.stdout });
lines.on('line', line => {
  const response = JSON.parse(line);
  const handler = pending.get(response.id);
  if (handler) { pending.delete(response.id); handler(response); }
});
const request = (method, params) => new Promise((resolve, reject) => {
  const id = ++nextId;
  const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`MCP ${method} timeout: ${stderr}`)); }, 10000);
  pending.set(id, response => { clearTimeout(timeout); response.error ? reject(new Error(JSON.stringify(response.error))) : resolve(response.result); });
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
try {
  const initialized = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'buyer-version-consumer', version: '1' } });
  assert.equal(initialized.protocolVersion, '2025-06-18');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const tool = await request('tools/call', { name: 'bwd_version_status', arguments: {} });
  assert.equal(tool.isError, false);
  assert.equal(tool.content.length, 1);
  const envelope = JSON.parse(tool.content[0].text);
  assert.equal(envelope.kind, 'version-status');
  assert.equal(envelope.ok, true);
  const resource = await request('resources/read', { uri: 'bwd://status/version' });
  assert.equal(resource.contents.length, 1);
  assert.equal(resource.contents[0].mimeType, 'application/json');
  assert.deepEqual(JSON.parse(resource.contents[0].text), envelope);
  assert.deepEqual(envelope.data.releaseCohort, expected);
  if (expected.status === 'available') {
    assert.equal(envelope.data.server.packageVersion, expected.components.mcp);
    assert.equal(envelope.data.mcp.protocolVersion, expected.protocols.mcp);
    assert.deepEqual({
      schemaVersion: String(envelope.data.profile.schemaVersion),
      compilerProtocolVersion: String(envelope.data.profile.compilerProtocolVersion),
      diagnosticSchemaVersion: String(envelope.data.profile.diagnosticSchemaVersion),
    }, { schemaVersion: expected.protocols.profileSchema, compilerProtocolVersion: expected.protocols.compiler, diagnosticSchemaVersion: expected.protocols.diagnostics });
  } else {
    assert.equal(Object.hasOwn(envelope.data.releaseCohort, 'bomHash'), false);
    assert.match(envelope.data.releaseCohort.reason, /^cohort-artifact-(?:unavailable|invalid)$/);
  }
  child.stdin.end();
  const exit = await exited;
  assert.equal(exit.code, 0, stderr);
  console.log(JSON.stringify({ protocol: initialized.protocolVersion, toolResourceIdentical: true, versionStatus: envelope.data, exit }));
} finally {
  lines.close();
  if (child.exitCode === null) child.kill();
}
