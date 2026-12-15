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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-policy-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/viewport-policy-browser-fixture.ts')], outfile: join(root, 'test/viewport-policy-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/viewport-policy-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/viewport-policy-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/viewport-policy.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Viewport policy demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Viewport policy fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.viewportPolicyFixture && document.querySelector('[data-node-id=start]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Viewport policy fixture did not finish loading.');
  const read = expression => evaluate(`window.viewportPolicyFixture.${expression}`);
  const mouse = async (type, x, y, buttons = 0) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('mouseMoved', 350, 300); await mouse('mousePressed', 350, 300, 1); await mouse('mouseMoved', 370, 300, 1);
  assert.ok((await read('events')).some(event => event.type === 'start'), 'Mouse pan must start.');
  await read('canvas.setViewportPolicy({maxZoom:.5})');
  const panBefore = await read('canvas.getViewport()'); const panEvents = await read('events.length');
  await mouse('mouseMoved', 410, 300, 1); assert.deepEqual(await read('canvas.getViewport()'), panBefore); assert.equal(await read('events.length'), panEvents);
  assert.equal((await read('events')).filter(event => event.type === 'cancel').length, 1); await mouse('mouseReleased', 410, 300);
  await read('canvas.setViewportPolicy({maxZoom:2})'); await read('canvas.setViewport({x:0,y:0,zoom:1})'); await read('events.splice(0)');
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x:350,y:300,id:1}] });
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x:350,y:300,id:1},{x:500,y:300,id:2}] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{x:340,y:300,id:1},{x:510,y:300,id:2}] });
  assert.ok((await read('canvas.getViewport()')).zoom > 1, 'Two real touch pointers must zoom when they move apart.');
  assert.ok((await read('events')).some(event => event.type === 'start'), 'Touch pinch must start.');
  await read('canvas.setViewportPolicy({maxZoom:.5})'); const pinchBefore=await read('canvas.getViewport()'); const pinchEvents=await read('events.length');
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{x:320,y:300,id:1},{x:530,y:300,id:2}] });
  assert.deepEqual(await read('canvas.getViewport()'),pinchBefore); assert.equal(await read('events.length'),pinchEvents);
  assert.ok((await read('events')).some(event=>event.type==='cancel')); await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await call('Emulation.setTouchEmulationEnabled', { enabled: false });
  await read('canvas.setViewportPolicy({maxZoom:2})'); await read('canvas.setViewport({x:0,y:0,zoom:1})');
  await evaluate("document.querySelector('#canvas').style.width='600px'"); await read('events.splice(0)'); await read('legacy.splice(0)');
  await read('canvas.setViewportPolicy({translateExtent:{minX:0,minY:0,maxX:40,maxY:40}})');
  assert.equal((await read('canvas.getViewport()')).x,280); assert.deepEqual((await read('events')).map(event=>event.type),['change']);
  assert.equal((await read('legacy')).length,1); await read('canvas.setViewportPolicy({})'); assert.equal((await read('events')).length,1); assert.equal((await read('legacy')).length,1);
  await read('canvas.setViewportPolicy({translateExtent:null})'); await read('events.splice(0)'); await read('reenter()');
  await read('canvas.setViewportPolicy({maxZoom:.5})'); const events=await read('events');
  assert.deepEqual(events.map(event=>event.viewport.zoom),[.5,.25]);
  for (const event of events) { assert.deepEqual(event.actual,event.viewport); assert.ok(event.transform.includes(`scale(${event.viewport.zoom})`)); }
  assert.equal((await read('canvas.getViewport()')).zoom,.25);
  await read('canvas.setViewportPolicy({maxZoom:2})'); await read('events.splice(0)');
  assert.equal(await read('canvas.animateViewport({x:120,y:30,zoom:1},{duration:100,interpolate:"linear",reducedMotion:false})'), 'committed');
  const animated = (await read('events')).filter(event => event.type === 'change'); assert.ok(animated.length > 1, 'RAF transition must render multiple frames.');
  for (const event of animated) { assert.deepEqual(event.actual,event.viewport); const scale = Number(event.transform.match(/scale\(([^)]+)\)/)?.[1]); assert.ok(Math.abs(scale - event.viewport.zoom) < 1e-5); }
  await evaluate("document.documentElement.classList.add('bh-motion-reduced')"); await read('events.splice(0)');
  assert.equal(await read('canvas.animateViewport({x:10,y:20,zoom:1},{duration:100})'), 'committed');
  assert.equal((await read('events')).filter(event => event.type === 'change').length, 1, 'Reduced motion must apply immediately.');
  await evaluate("document.documentElement.classList.remove('bh-motion-reduced')"); await read('canvas.setViewport({x:0,y:0,zoom:1})'); await read('events.splice(0)');
  assert.equal(await read('canvas.zoomIn({duration:100,reducedMotion:false})'), 'committed');
  assert.ok((await read('events')).filter(event => event.type === 'change').length > 1);
  const zoomed = await read('canvas.getViewport()'); assert.ok(Math.abs(zoomed.zoom - 1.2) < 1e-9);
  assert.equal(await read('canvas.fitBoundsAsync({x:0,y:0,width:1000,height:400},{padding:{left:"100px",right:"100px"}})'), 'committed');
  assert.ok(Math.abs((await read('canvas.getViewport()')).zoom - .4) < 1e-9);
  await read('canvas.setViewport({x:0,y:0,zoom:1})');
  await read('canvas.setNavigationGestures({vueFlowGestures:true,panOnScroll:true,panOnScrollSpeed:.5,panOnScrollMode:"vertical"})');
  await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 350, y: 300, deltaX: 10, deltaY: 40 });
  assert.deepEqual(await read('canvas.getViewport()'), { x: 0, y: -20, zoom: 1 });
  await read('canvas.setViewport({x:0,y:0,zoom:1})'); await read('events.splice(0)');
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: 350, y: 300, button: 'left', buttons: 1, clickCount: 2 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 350, y: 300, button: 'left', buttons: 0, clickCount: 2 });
  await evaluate('new Promise(resolve => setTimeout(resolve, 350))');
  assert.ok(Math.abs((await read('canvas.getViewport()')).zoom - 2) < 1e-9);
  assert.ok((await read('events')).filter(event => event.type === 'change').length > 1, 'Double-click zoom must animate across frames.');
  console.log('Chromium viewport regression passed: policy, pan, emulated pinch, resize, no-op, event state/DOM, reentrancy, RAF transition and reduced motion.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
