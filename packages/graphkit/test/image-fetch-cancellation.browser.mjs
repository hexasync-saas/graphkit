import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-image-fetch-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/image-fetch-cancellation.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  let slowRequests = 0; let flakyRequests = 0; let released = false; const waiting = [];
  const finish = res => { if (!res.destroyed) { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); res.end(png); } };
  server = createServer((req, res) => {
    if (req.url === '/slow.png') { slowRequests++; if (released) finish(res); else waiting.push(res); }
    else if (req.url === '/slow-count') { res.writeHead(200, { 'cache-control': 'no-store' }); res.end(String(slowRequests)); }
    else if (req.url === '/release') { released = true; waiting.splice(0).forEach(finish); res.end('ok'); }
    else if (req.url === '/flaky.png') { flakyRequests++; if (flakyRequests === 1) { res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length + 10 }); res.write(png); setTimeout(() => res.destroy(), 25); } else { res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); res.end(png); } }
    else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }
  }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  const values = JSON.parse(output);
  assert.equal(values.independent, true); assert.equal(values.aborted, true); assert.equal(values.afterAbort, true); assert.equal(values.failed, true);
  const expected = `data:image/png;base64,${png.toString('base64')}`;
  assert.equal(values.secondImage, expected); assert.equal(values.retryImage, expected); assert.equal(values.recovered, expected);
  assert.equal(flakyRequests, 2); assert.ok(slowRequests >= 2);
  console.log('Chromium image fetch cancellation isolation and network retry passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
