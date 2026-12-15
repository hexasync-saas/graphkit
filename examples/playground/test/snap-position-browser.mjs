import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable && !process.argv.includes('--serve')) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-snap-position-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/snap-position-browser-fixture.ts')], outfile: join(root, 'test/snap-position-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/snap-position-browser-fixture.css"><style>body{margin:0} #canvas{margin:73px 0 0 91px;width:700px;height:400px}</style></head><body><main id="canvas"></main><script type="module" src="/dist/snap-position-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Snap position demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Snap position fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.snapPositionFixture && document.querySelector('[data-node-id=a]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Snap fixture did not finish loading.');
  const read = expression => evaluate(`window.snapPositionFixture.${expression}`);
  const coordinates = await evaluate(`(() => { const r=document.querySelector('.graphkit-canvas').getBoundingClientRect(); return {left:r.left,top:r.top}; })()`);
  assert.ok(coordinates.left > 0 && coordinates.top > 0);
  const point = {x:coordinates.left+20+27*2,y:coordinates.top+30+33*2};
  assert.deepEqual(await read(`canvas.screenToFlowPosition(${JSON.stringify(point)})`), {x:30,y:40});
  assert.deepEqual(await read(`canvas.screenToFlowPosition(${JSON.stringify(point)},{snapToGrid:false})`), {x:27,y:33});
  assert.deepEqual(await read('canvas.flowToScreenPosition({x:27,y:33})'),point);
  assert.deepEqual(await read(`canvas.screenToFlowPosition(${JSON.stringify(point)},{snapGrid:[7,6]})`),{x:28,y:36});
  await read('canvas.panBy({x:100,y:100})');
  assert.deepEqual(await read('canvas.getViewport()'),{x:20,y:30,zoom:2});
  assert.deepEqual(await read(`canvas.screenToFlowPosition(${JSON.stringify(point)})`),{x:30,y:40});
  const p = await evaluate(`(() => { const r=document.querySelector('[data-node-id=a]').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  const mouse = (type, p, buttons = 0) => call('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved',p); await mouse('mousePressed',p,1); await mouse('mouseMoved',{x:p.x+46,y:p.y},1); await mouse('mouseReleased',{x:p.x+46,y:p.y});
  assert.equal(await read("canvas.graphState.getNode('a').position.x"),50, 'Raw coordinate override must not disable subsequent drag snapping');
  console.log('Chromium snapped conversion passed: pane offset, zoom/pan, raw and grid overrides, controlled viewport and pointer drag.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
