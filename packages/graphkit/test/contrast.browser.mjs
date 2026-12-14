import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/contrast.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.body?.dataset.result)");
  const output = await evaluate("document.body.dataset.result");
  if (output.startsWith('error ')) throw Error(output);
  const values = JSON.parse(output);
  for (const { normal, high, restored, accent, normalControls, highControls, restoredControls } of values) {
    for (const role of ['edge', 'label', 'labelBorder', 'border', 'muted', 'tone', 'group', 'subroutine', 'subroutineDivider', 'legendNode', 'legendSubroutine', 'legendLabel']) assert.equal(high[role], high.text, role);
    assert.equal(high.focusWidth, accent); for (const name of Object.keys(highControls)) assert.equal(highControls[name], accent, name); assert.deepEqual(restoredControls, normalControls); assert.equal(high.failure, normal.failure); assert.equal(high.failedGroup, normal.failedGroup); assert.equal(high.legendIcon, normal.legendIcon); assert.equal(high.customEdge, normal.customEdge); assert.equal(high.legendCustomEdge, normal.legendCustomEdge); assert.equal(high.legendCustomEdge, high.customEdge); assert.equal(high.selected, normal.selected);
    assert.deepEqual(restored, normal);
  }
  assert.notEqual(values[0].high.text, values[1].high.text);
  const runtimeFocus = JSON.parse(await evaluate('document.body.dataset.runtimeFocus'));
  for (const focus of runtimeFocus) { assert.equal(focus.retained, true); assert.equal(focus.highWidth, '4px'); assert.equal(focus.beforeWidth, '2px'); assert.equal(focus.afterWidth, '2px'); }
  assert.deepEqual(JSON.parse(await evaluate('document.body.dataset.shadowPanelFocus')), { before: '2px', high: '4px', retained: true });
  const extraFocus = JSON.parse(await evaluate('document.body.dataset.extraFocus')); for (const value of extraFocus) { assert.equal(value.before, '2px'); assert.equal(value.high, '4px'); assert.equal(value.after, '2px'); assert.equal(value.retained, true); }
  const panel = JSON.parse(await evaluate('document.body.dataset.panelFocus')); for (const value of panel) assert.deepEqual(value, { normalPanel: '2px', highPanel: '4px', highOnCanvas: '4px', retained: true });
  const shadow = JSON.parse(await evaluate('document.body.dataset.shadow'));
  assert.equal(shadow.high, shadow.text); assert.equal(shadow.restored, shadow.before);
  console.log('Runtime high contrast and light/dark semantic roles passed in Chromium.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
