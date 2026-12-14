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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-fit-view-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/fit-view-browser-fixture.ts')], outfile: join(root, 'test/fit-view-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/fit-view-browser-fixture.css"><style>body{margin:0} #canvas,#controlled{width:700px;height:350px}</style></head><body><main id="canvas"></main><main id="controlled"></main><script type="module" src="/dist/fit-view-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Fit view demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Fit view fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.fitViewFixture && document.querySelector('#canvas [data-node-id=a]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Fit fixture did not finish loading.');
  const read = expression => evaluate(`window.fitViewFixture.${expression}`);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  assert.equal(await read("canvas.fitView({nodes:[{id:'b'}],padding:0})"), true);
  let view = await read('canvas.getViewport()');
  const rect = await read("canvas.getNodeBounds('b')");
  assert.ok(Math.abs(view.x+(rect.x+rect.width/2)*view.zoom-350)<1);
  assert.ok(Math.abs(view.y+(rect.y+rect.height/2)*view.zoom-175)<1);
  const before = view; assert.equal(await read("canvas.fitView({nodes:[{id:'hidden'}]})"),false); assert.deepEqual(await read('canvas.getViewport()'),before);
  assert.equal(await read("canvas.fitView({nodes:[{id:'hidden'}],includeHiddenNodes:true,padding:0})"),true);
  view = await read('canvas.getViewport()'); assert.ok(Math.abs(view.x+2050*view.zoom-350)<1);
  assert.equal(await read("canvas.fitView({nodes:[{id:'child'}]})"),false);
  assert.equal(await read("canvas.fitView({nodes:[{id:'child'}],includeHiddenNodes:true,padding:0})"),true);
  view = await read('canvas.getViewport()'); assert.ok(Math.abs(view.x+2590*view.zoom-350)<1); assert.ok(Math.abs(view.y+80*view.zoom-175)<1);
  await read("canvas.fitView({nodes:[{id:'a'},{id:'b'}],padding:0})"); const unpadded = await read('canvas.getViewport().zoom');
  await read("canvas.fitView({nodes:[{id:'a'},{id:'b'}],padding:'10%'})"); assert.ok(await read('canvas.getViewport().zoom')<unpadded);
  const old = await read('controlled.getViewport()');
  assert.equal(await read("controlled.fitView({nodes:[{id:'b'}],padding:0})"),false); assert.deepEqual(await read('controlled.getViewport()'),old); assert.ok((await read('proposals')).length>0);
  await read("setDecision('reject')"); assert.equal(await read("controlled.fitView({nodes:[{id:'b'}],padding:0})"),false); assert.deepEqual(await read('controlled.getViewport()'),old);
  await evaluate("document.querySelector('#canvas').style.width='400px'; document.querySelector('#canvas').style.height='200px'");
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  assert.equal(await read("canvas.fitView({nodes:[{id:'b'}],padding:0})"),true); view=await read('canvas.getViewport()');
  assert.ok(Math.abs(view.x+(rect.x+rect.width/2)*view.zoom-200)<1); assert.ok(Math.abs(view.y+(rect.y+rect.height/2)*view.zoom-100)<1);
  await evaluate("document.querySelector('#canvas').style.display='none'");
  assert.equal(await read("canvas.fitView({nodes:[{id:'b'}]})"),false);
  console.log('Chromium fit view passed: subset, hidden/collapsed, padding, deferred/rejected viewport and resized/hidden pane.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
