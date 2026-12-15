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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-node-drag-events-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/node-drag-browser-fixture.ts')], outfile: join(root, 'test/node-drag-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/node-drag-browser-fixture.css"></head><body><main id="first" style="width:600px;height:300px"></main><main id="second" style="width:600px;height:300px"></main><script type="module" src="/dist/node-drag-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Connection events demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Connection events fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.nodeDragFixture && document.querySelector('#second [data-node-id=a]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Node drag fixture did not finish loading.');
  const read = expression => evaluate(`window.nodeDragFixture.${expression}`);
  const center = selector => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  const mouse = (type, p, buttons = 0) => call('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons, clickCount: 1 });
  const click = async p => { await mouse('mouseMoved', p); await mouse('mousePressed', p, 1); await mouse('mouseReleased', p); };
  let p = await center('#first [data-node-id=a]'); await click(p);
  assert.equal((await read('a.events')).length, 0, 'Click must not start a drag');
  await mouse('mouseMoved', p); await mouse('mousePressed', p, 1); await mouse('mouseMoved', {x:p.x+30,y:p.y+15}, 1); await mouse('mouseReleased', {x:p.x+30,y:p.y+15});
  let events = await read('a.events');
  assert.deepEqual(events.map(e=>e.type), ['nodeDragStart','nodeDrag','nodeDragStop']);
  assert.deepEqual(events.map(e=>e.nativeType), ['pointermove','pointermove','pointerup']);
  assert.ok(events.every(e=>e.identity && e.instance && e.value===1));
  assert.deepEqual(events[1].group.map(n=>n.id), ['a','b']); assert.deepEqual(events[1].position, {x:60,y:65});
  assert.equal(events.at(-1).outcome, 'committed'); assert.equal((await read('b.events')).length,0);
  p = await center('#second [data-node-id=a]'); await mouse('mouseMoved', p); await mouse('mousePressed', p, 1); await mouse('mouseMoved', {x:p.x+30,y:p.y}, 1); await mouse('mouseReleased', {x:p.x+30,y:p.y});
  events = await read('b.events'); assert.equal(events.at(-1).outcome, 'proposed'); assert.equal(events.at(-1).position.x,60);
  assert.equal(await read("b.canvas.graphState.getNode('a').position.x"),30); assert.ok(events.every(e=>e.identity && e.instance && e.value===1));
  await call('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:1});
  p = await center('#second [data-node-id=a]'); await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+35,y:p.y,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  events = await read('b.events'); assert.equal(events.at(-1).type,'nodeDragStop'); assert.equal(events.at(-1).outcome,'cancelled');
  assert.equal(events.at(-1).nativeType,'pointercancel'); assert.equal(events.at(-1).pointerType,'touch'); assert.equal(events.at(-1).identity,true);
  console.log('Chromium node drag passed: mouse, group, click, controlled deferred, touch cancellation, native identity, snapshots and instance isolation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
