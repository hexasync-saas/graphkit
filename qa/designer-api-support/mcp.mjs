import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolveWorkflowDesignerMcpStdioEntrypoint } from '@beehexa/workflow-designer-mcp';

const expected = JSON.parse(await readFile(process.argv[2], 'utf8'));
const entrypoint = process.argv[3] ?? resolveWorkflowDesignerMcpStdioEntrypoint();
const observations = [];
for (const scenario of [
  { name: 'Visual Studio Code', version: '1.140.0', protocol: '2025-06-18', support: 'measured-supported', status: 'pass' },
  { name: 'Visual Studio Code', version: '1.100.0', protocol: '2024-11-05', support: 'manual-unverified', status: 'could-not-measure' },
  { name: 'Cursor', version: 'unmeasured', protocol: '2025-03-26', support: 'manual-unverified', status: 'could-not-measure' },
  { name: 'Claude Desktop', version: 'unmeasured', protocol: '2025-06-18', support: 'unsupported', status: 'fail' },
]) {
  const child = spawn(process.execPath, [entrypoint], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let nextId = 0;
  let stderr = '';
  child.stderr.on('data', bytes => { stderr += bytes; });
  lines.on('line', line => {
    const response = JSON.parse(line);
    const handler = pending.get(response.id);
    if (handler) { pending.delete(response.id); handler(response); }
  });
  const rawRequest = (method, params) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`MCP ${method} timeout: ${stderr}`)); }, 10000);
    pending.set(id, response => { clearTimeout(timeout); resolve(response); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const request = async (method, params) => {
    const response = await rawRequest(method, params);
    assert.equal(response.error, undefined, JSON.stringify(response.error));
    return response.result;
  };
  const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
  try {
    const initialized = await request('initialize', { protocolVersion: scenario.protocol, capabilities: {}, clientInfo: { name: scenario.name, version: scenario.version } });
    assert.equal(initialized.protocolVersion, scenario.protocol);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const index = await request('resources/read', { uri: 'bwd://index' });
    assert.ok(index.contents[0].text.includes('bwd://docs/package-selection-reference'));
    const reference = await request('resources/read', { uri: 'bwd://docs/package-selection-reference' });
    const body = reference.contents[0].text;
    const referenceSha256 = createHash('sha256').update(body).digest('hex');
    assert.equal(referenceSha256, expected.referenceSha256, 'MCP buyer policy differs from installed Docs');
    const current = await request('resources/read', { uri: 'bwd://docs/vscode-intellisense-mcp' });
    assert.equal(createHash('sha256').update(current.contents[0].text).digest('hex'), expected.clientChapterSha256);
    const tool = await request('tools/call', { name: 'bwd_doctor', arguments: {} });
    const report = JSON.parse(tool.content[0].text).data;
    const support = report.checks.find(check => check.id === 'client-compatibility');
    assert.equal(support.status, scenario.status);
    assert.equal(support.observed.supportState, scenario.support);
    assert.equal(support.observed.protocolCompatible, true);
    assert.equal(report.checks.find(check => check.id === 'protocol-negotiation').status, 'pass');
    if (scenario.support === 'manual-unverified') {
      assert.deepEqual(support.diagnostics.map(item => [item.code, item.severity]), [['DESIGNER_MCP_CLIENT_VERSION_UNTESTED', 'info']]);
      assert.equal(Object.hasOwn(support.observed, 'evidenceId'), false);
    }
    const invalidTool = await rawRequest('tools/call', { name: 'bwd_doctor', arguments: { unexpected: true } });
    assert.equal(invalidTool.error?.code, -32602, 'strict tool-input guard was bypassed');
    const unknownResource = await rawRequest('resources/read', { uri: 'bwd://docs/../../private' });
    assert.ok(unknownResource.error, 'exact resource URI guard was bypassed');
    const version = JSON.parse((await request('tools/call', { name: 'bwd_version_status', arguments: {} })).content[0].text).data;
    assert.equal(version.releaseCohort.bomHash, expected.bomHash);
    child.stdin.end();
    const exit = await exited;
    assert.equal(exit.code, 0, stderr);
    observations.push({ scenario, negotiatedProtocol: initialized.protocolVersion, support, versionStatus: version, referenceSha256, strictToolInputRejected: true, exactResourceUriRejected: true, exit });
  } finally {
    lines.close();
    if (child.exitCode === null) child.kill();
  }
}
console.log(JSON.stringify({ entrypoint, platform: process.platform, observations }));
