import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { consumerDocumentationBundle } from '@beehexa/workflow-designer-docs';
import { resolveWorkflowDesignerMcpStdioEntrypoint } from '@beehexa/workflow-designer-mcp';

const document = consumerDocumentationBundle.find(item => item.id === 'embedding-vanilla');
const child = spawn(process.execPath, [process.argv[2] ?? resolveWorkflowDesignerMcpStdioEntrypoint()], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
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
  const initialized = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'generic-contract-consumer', version: '1' } });
  assert.equal(initialized.protocolVersion, '2025-06-18');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  const listed = await request('resources/list', {});
  assert.ok(listed.resources.some(resource => resource.uri === document.uri));
  const read = await request('resources/read', { uri: document.uri });
  assert.deepEqual(read.contents.map(content => ({ uri: content.uri, mimeType: content.mimeType, text: content.text })), [{ uri: document.uri, mimeType: 'text/markdown', text: document.content }]);
  child.stdin.end();
  const exit = await exited;
  assert.equal(exit.code, 0, stderr);
  console.log(JSON.stringify({ uri: document.uri, protocol: initialized.protocolVersion, resourceListed: true, exactDocumentRead: true, exit }));
} finally {
  lines.close();
  if (child.exitCode === null) child.kill();
}
