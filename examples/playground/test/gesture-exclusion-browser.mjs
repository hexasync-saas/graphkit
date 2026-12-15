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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-gesture-exclusion-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/gesture-exclusion-browser-fixture.ts')], outfile: join(root, 'test/gesture-exclusion-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/gesture-exclusion-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/gesture-exclusion-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/gesture-exclusion.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Gesture exclusion demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Gesture exclusion fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.gestureExclusionFixture && document.querySelector('#nested'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Gesture exclusion fixture did not finish loading.');
  const read = expression => evaluate(`window.gestureExclusionFixture.${expression}`);
  const center = selector => evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  const mouse = (type,p,buttons=0) => call('Input.dispatchMouseEvent',{type,...p,button:'left',buttons,clickCount:1});
  const drag = async (selector,dx) => {const start=await center(selector);await mouse('mouseMoved',start);await mouse('mousePressed',start,1);await mouse('mouseMoved',{x:start.x+dx,y:start.y},1);await mouse('mouseReleased',{x:start.x+dx,y:start.y});};
  const wheel = async selector => {const p=await center(selector);await call('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:-100});};
  const initial=await read('canvas.graphState.getNode("a").position');
  await drag('#nested',30); assert.deepEqual(await read('canvas.graphState.getNode("a").position'),initial);
  const initialView=await read('canvas.getViewport()'); await wheel('#nested'); assert.deepEqual(await read('canvas.getViewport()'),initialView);
  await evaluate("document.querySelector('#nested').focus()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',windowsVirtualKeyCode:90}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'z',code:'KeyZ',windowsVirtualKeyCode:90}); assert.deepEqual(await read('keys'),['z']);
  await evaluate("document.querySelector('#nested').parentElement.className='nopan nowheel'");
  await drag('#nested',15); const nodeAfterNoPan=await read('canvas.graphState.getNode("a").position'); assert.ok(nodeAfterNoPan.x>initial.x,'nopan must not disable node dragging.');
  await read(`canvas.setGesturePolicy({noDragClassName:'halt-drag',noWheelClassName:'halt-wheel',noPanClassName:'halt-pan'})`);
  await wheel('#nested'); assert.ok((await read('canvas.getViewport()')).zoom>initialView.zoom,'Old nowheel must stop matching after reconfiguration.');
  await read('canvas.setViewport({x:0,y:0,zoom:1})');
  await drag('#nested',30); const moved=await read('canvas.graphState.getNode("a").position'); assert.ok(moved.x>nodeAfterNoPan.x,'Old nodrag must stop matching after reconfiguration.');
  await evaluate("document.querySelector('#nested').parentElement.className='halt-drag halt-wheel'");
  await drag('#nested',30); assert.deepEqual(await read('canvas.graphState.getNode("a").position'),moved);
  await wheel('#nested'); assert.deepEqual(await read('canvas.getViewport()'),initialView);
  await evaluate("document.querySelector('#nested').parentElement.classList.remove('halt-wheel')"); await wheel('#nested');
  assert.ok((await read('canvas.getViewport()')).zoom>initialView.zoom,'Wheel must zoom after exclusion class removed.');
  await read('canvas.setViewport({x:0,y:0,zoom:1})');
  await evaluate("document.querySelector('.graphkit-canvas').classList.add('halt-pan')");
  await drag('[data-workflow-scene]',35); assert.deepEqual(await read('canvas.getViewport()'),initialView);
  await evaluate("document.querySelector('.graphkit-canvas').classList.remove('halt-pan')");
  await drag('[data-workflow-scene]',35); assert.notDeepEqual(await read('canvas.getViewport()'),initialView);
  console.log('Chromium gesture exclusion passed: nested drag/wheel, runtime classes, pan and keyboard.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
