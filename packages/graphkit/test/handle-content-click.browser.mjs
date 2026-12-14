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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/handle-content-click.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1000,900', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  const read = () => evaluate('window.fixture.read()'); const at = selector => evaluate(`window.fixture.point(${JSON.stringify(selector)})`);
  const mouse = (type, p, buttons) => call('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, buttons, button: 'left', clickCount: 1 });
  const click = async p => { await mouse('mouseMoved', p, 0); await mouse('mousePressed', p, 1); await mouse('mouseReleased', p, 0); await new Promise(r => setTimeout(r, 50)); };
  const drop = await at('[data-node-id=b] [data-handle-kind=target]');
  // A: content button in a handle gets its click; the click bubbles to the handle and starts click-connect (Vue Flow).
  await click(await at('[data-node-id=a] [data-content=button]')); let s = await read();
  assert.deepEqual(s.clicks, ['button'], 'the handle content receives its click'); assert.equal(s.connecting, 'click:a', 'unstopped content click bubbles to click-connect');
  await click(drop); s = await read(); assert.equal(s.connecting, null); assert.deepEqual(s.edges, ['a>b'], 'click-connect completes on the target');
  await evaluate('window.fixture.reset()');
  // B: content that stops propagation keeps its click and does not start click-connect.
  await click(await at('[data-node-id=c] [data-content=button-stop]')); s = await read();
  assert.deepEqual(s.clicks, ['button-stop']); assert.equal(s.connecting, null, 'stopped content click does not click-connect');
  await evaluate('window.fixture.reset()');
  // C: a bare handle still click-connects.
  await click(await at('[data-node-id=d] [data-handle-kind=source]')); s = await read(); assert.equal(s.connecting, 'click:d');
  await click(drop); s = await read(); assert.deepEqual(s.edges, ['a>b', 'd>b']);
  // D: a real drag from the content button connects; no click reaches the content and no click-connect remains.
  const from = await at('[data-node-id=c] [data-content=button-stop]');
  await mouse('mouseMoved', from, 0); await mouse('mousePressed', from, 1);
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', { x: from.x + (drop.x - from.x) * i / 6, y: from.y + (drop.y - from.y) * i / 6 }, 1);
  await mouse('mouseReleased', drop, 0); await new Promise(r => setTimeout(r, 50)); s = await read();
  assert.deepEqual(s.edges, ['a>b', 'd>b', 'c>b'], 'drag connects'); assert.deepEqual(s.clicks, [], 'no content click after a drag'); assert.equal(s.connecting, null, 'no click-connect after a drag');
  console.log('Handle content click, bare-handle click-connect and drag connect verified.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
