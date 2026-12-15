// Chromium check of the exact canvas default-arrow eraser model. Run from the repository root:
// CHROMIUM_PATH=/path/to/chrome node packages/graphkit/test/whiteboard-canvas-default-marker.browser.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'whiteboard-canvas-marker-')); let server, chrome, socket;
try {
  const bundle = await build({entryPoints: [resolve('packages/graphkit/test/whiteboard-canvas-default-marker.browser.fixture.ts')],bundle:true,write:false,format:'iife',logLevel:'silent'});
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8') + await readFile(resolve('packages/graphkit/styles/theme.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:" }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  // The exact model certifies tens of thousands of pixels; the page title reports progress if it stalls.
  await wait("Boolean(document.querySelector('#result')?.textContent)").catch(async error => { throw Error(`${error.message}; progress: ${await evaluate('document.title')}`); });
  const output = JSON.parse(await evaluate("document.querySelector('#result').textContent"));
  console.log(JSON.stringify({ ...output, results: undefined }, null, 1)); console.table(output.results?.map(item => ({ size: item.size, dir: `${item.dir.x.toFixed(3)},${item.dir.y.toFixed(3)}`, compared: item.compared })));
  assert.equal(output.error, undefined);
  const { evidence, constant } = output;
  assert.deepEqual({ viewBox: evidence.viewBox, refX: evidence.refX, refY: evidence.refY, markerUnits: evidence.markerUnits, size: evidence.size, d: evidence.d }, { viewBox: constant.viewBox.join(' '), refX: String(constant.refX), refY: String(constant.refY), markerUnits: constant.markerUnits, size: String(constant.defaultSize), d: constant.path });
  assert.equal(output.outline, true, 'the canvas paints the default arrow outline');
  assert.ok(output.compared > 5000, `too few certified pixels: ${output.compared}`);
  assert.ok(output.fillOnlyMismatches > 0, 'the fill-only model must be visibly short of the painted outline');
  assert.equal(output.mismatchCount, 0, JSON.stringify(output.mismatches));
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
