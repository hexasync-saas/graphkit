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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-fit-async-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/fit-view-async-browser-fixture.ts')], outfile: join(root, 'test/fit-view-async-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/fit-view-async-browser-fixture.css"><style>body{margin:0} #canvas,#controlled{width:700px;height:300px} #canvas{display:none}</style></head><body><main id="canvas"></main><main id="controlled"></main><script type="module" src="/dist/fit-view-async-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Async fit demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Async fit fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.fitAsyncFixture && document.querySelector('#controlled [data-node-id=group]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Async fit fixture did not finish loading.');
  const read = expression => evaluate(`window.fitAsyncFixture.${expression}`);
  await read("start({nodes:[{id:'group'}],padding:0})");
  await evaluate('new Promise(resolve => setTimeout(resolve, 100))'); assert.equal(await read('outcome ?? null'),null);
  await evaluate("document.querySelector('#canvas').style.display='block'");
  assert.equal(await read('pending'),'committed'); assert.equal(await read('canvas.lifecycle.getSnapshot().nodesMeasured'),true);
  assert.equal(await read("controlled.fitViewAsync({nodes:[{id:'group'}],padding:0})"),'proposed'); assert.ok((await read('proposals')).length>0);
  await evaluate("document.querySelector('#canvas').style.display='none'"); await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  assert.deepEqual(await evaluate(`(async () => { const c=new AbortController(); const p=window.fitAsyncFixture.canvas.fitViewAsync({signal:c.signal}); c.abort(); return await p; })()`),'cancelled');
  const replacement = await evaluate(`(async () => { const c=window.fitAsyncFixture.canvas; const first=c.fitViewAsync(); const second=c.fitViewAsync(); c.cancelFitView(); return Promise.all([first,second]); })()`);
  assert.deepEqual(replacement,['cancelled','cancelled']);
  await evaluate(`(()=>{const c=window.fitAsyncFixture.canvas; window.coalescedFirst=c.fitViewAsync({nodes:[{id:'group'}],padding:0}); window.coalescedSecond=c.fitViewAsync({nodes:[{id:'group'}],padding:40});})()`);
  await evaluate("document.querySelector('#canvas').style.display='block'");
  assert.deepEqual(await evaluate('Promise.all([window.coalescedFirst,window.coalescedSecond])'),['committed','committed']);
  await evaluate("document.querySelector('#canvas').style.display='none'");

  await evaluate("document.querySelector('#canvas').style.display='block'"); await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await read('canvas.setViewport({x:0,y:0,zoom:1})');
  assert.equal(await read("canvas.fitViewAsync({nodes:[{id:'group'}],padding:0,duration:80,interpolate:'linear',reducedMotion:false})"),'committed');
  assert.notDeepEqual(await read('canvas.getViewport()'),{x:0,y:0,zoom:1});
  await read('canvas.setViewport({x:0,y:0,zoom:1})');
  await evaluate("window.fitEase=[]; window.fitAsyncFixture.canvas.setControlsFitViewOptions({nodes:[{id:'group'}],padding:0,duration:250,interpolate:'linear',ease:t=>{window.fitEase.push(t);return t}})");
  const button = await evaluate(`(() => { const r=document.querySelector('#canvas button[aria-label="Fit view"]').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:button.x,y:button.y,button:'left',clickCount:1}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:button.x,y:button.y,button:'left',clickCount:1});
  await evaluate('new Promise(resolve => setTimeout(resolve, 80))'); assert.ok((await evaluate('window.fitEase.length'))>0,'fit control used host easing'); assert.ok((await read('actions')).includes('fitView'));
  await read('canvas.cancelFitView()'); const stopped = await read('canvas.getViewport()'); await evaluate('new Promise(resolve => setTimeout(resolve, 300))'); assert.deepEqual(await read('canvas.getViewport()'),stopped,'cancelled fit does not later move viewport');
  await evaluate('window.fitAsyncFixture.canvas.setGraph({nodes:[],edges:[]})');
  const empty=await evaluate(`(async()=>{const c=window.fitAsyncFixture.canvas;const before=c.getViewport();const outcomes=await Promise.all([c.fitViewAsync(),c.fitViewAsync()]);return {before,after:c.getViewport(),outcomes}})()`);
  assert.deepEqual(empty.outcomes,['committed','committed']); assert.deepEqual(empty.after,empty.before);
  await evaluate("document.querySelector('#canvas').style.display='none'");
  assert.equal(await evaluate(`(async () => { const c=window.fitAsyncFixture.canvas; const p=c.fitViewAsync(); c.destroy(); return await p; })()`),'cancelled');
  console.log('Chromium async fit passed: delayed pane measurement, collapsed lifecycle, deferred host, abort/replacement/destroy and animation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
