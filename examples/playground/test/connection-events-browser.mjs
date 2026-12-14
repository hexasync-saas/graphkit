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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-connection-events-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/connection-events-browser-fixture.ts')], outfile: join(root, 'test/connection-events-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/connection-events-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/connection-events-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Connection events demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.connectionEventsFixture && document.querySelector('[data-node-id=a]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Connection events fixture did not finish loading.');
  const read = expression => evaluate(`window.connectionEventsFixture.${expression}`);
  const center = selector => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw Error('Missing ' + ${JSON.stringify(selector)}); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  const mouse = async (type, p, buttons = 0) => call('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons, clickCount: 1 });
  const click = async p => { await mouse('mouseMoved', p); await mouse('mousePressed', p, 1); await mouse('mouseReleased', p); };
  const source = '[data-node-id="a"] [data-handle-kind="source"]';
  const targetHandle = '[data-node-id="c"] [data-handle-kind="target"]';
  const a = await center(source); const c = await center(targetHandle);
  await mouse('mouseMoved', a); await mouse('mousePressed', a, 1); await mouse('mouseMoved', c, 1); await mouse('mouseReleased', c);
  let events = await read('events');
  assert.deepEqual(events.map(e => e.type), ['connectStart','connectionProgress','connect','connectEnd']);
  assert.deepEqual(events.map(e => e.nativeType), ['pointermove','pointermove','pointerup','pointerup']);
  assert.ok(events.every(e => e.identity && e.instance)); assert.equal(events.at(-1).outcome, 'committed');
  await read('reset(true)');await read(`canvas.setConnectionLineAppearance({lineClass:'host-preview',lineStyle:{stroke:'rgb(255, 0, 0)',strokeWidth:4},lineType:'bezier',lineMarkerEnd:{type:'arrowclosed',color:'red'}})`); await click(await center(source));const previewTarget=await center(targetHandle);await mouse('mouseMoved',previewTarget);
  const preview=await evaluate(`(()=>{const path=document.querySelector('[data-connection-preview]'),s=getComputedStyle(path),matrix=path.getScreenCTM(),a=path.getPointAtLength(0).matrixTransform(matrix),b=path.getPointAtLength(path.getTotalLength()).matrixTransform(matrix);return{class:path.getAttribute('class'),display:s.display,stroke:s.stroke,width:s.strokeWidth,d:path.getAttribute('d'),marker:path.getAttribute('marker-end'),start:{x:a.x,y:a.y},end:{x:b.x,y:b.y}}})()`);assert.deepEqual({class:preview.class,display:preview.display,stroke:preview.stroke,width:preview.width},{class:'host-preview',display:'inline',stroke:'rgb(255, 0, 0)',width:'4px'});assert.match(preview.d,/C/);assert.match(preview.marker,/connection-end/);const sourceCenter=await center(source);assert.ok(Math.hypot(preview.start.x-sourceCenter.x,preview.start.y-sourceCenter.y)<.1);assert.ok(Math.hypot(preview.end.x-previewTarget.x,preview.end.y-previewTarget.y)<.1);await read(`canvas.setConnectionLineAppearance({lineType:'step',lineMarkerEnd:null})`);assert.doesNotMatch(await evaluate(`document.querySelector('[data-connection-preview]').getAttribute('d')`),/C/);assert.equal(await evaluate(`document.querySelector('[data-connection-preview]').hasAttribute('marker-end')`),false);await mouse('mousePressed',previewTarget,1);await mouse('mouseReleased',previewTarget);assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-connection-preview]')).display`),'none');
  events = await read('events');
  assert.deepEqual(events.map(e => e.type), ['clickConnectStart','connectionProgress','connect','clickConnectEnd']);
  // Both ends use the native click, as Vue Flow's Handle onClick does; a click on handle content reaches the content first.
  assert.deepEqual(events.map(e => e.nativeType), ['click','pointermove','click','click']);
  assert.ok(events.every(e => e.identity && e.instance)); assert.equal(events.at(-1).outcome, 'proposed');
  await read('reset(true)');const quickA=await center(source),quickC=await center(targetHandle);
  await Promise.all([['mouseMoved',quickA,0],['mousePressed',quickA,1],['mouseReleased',quickA,0],['mouseMoved',quickC,0],['mousePressed',quickC,1],['mouseReleased',quickC,0]].map(([type,p,buttons])=>call('Input.dispatchMouseEvent',{type,...p,button:'left',buttons,clickCount:1})));
  events=await read('events');assert.equal(events.at(-1)?.outcome,'proposed');assert.ok(events.every(event=>event.trusted && event.identity));
  await read('reset(true)');
  await evaluate(`document.querySelector(${JSON.stringify('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]')}).focus()`);
  await call('Input.dispatchKeyEvent', { type:'keyDown', key:'Enter', code:'Enter', windowsVirtualKeyCode:13 });
  await call('Input.dispatchKeyEvent', { type:'keyUp', key:'Enter', code:'Enter', windowsVirtualKeyCode:13 });
  await evaluate(`document.querySelector(${JSON.stringify(targetHandle)}).focus()`);
  await call('Input.dispatchKeyEvent', { type:'keyDown', key:'Enter', code:'Enter', windowsVirtualKeyCode:13 });
  await call('Input.dispatchKeyEvent', { type:'keyUp', key:'Enter', code:'Enter', windowsVirtualKeyCode:13 });
  events = await read('events');
  assert.deepEqual(events.map(e=>e.type), ['clickConnectStart','reconnectStart','reconnect','clickConnectEnd','reconnectEnd']);
  assert.ok(events.every(e=>e.nativeType==='keydown' && e.identity && e.instance));
  assert.equal(events.at(-1).outcome,'proposed'); assert.equal(events.at(-1).edge.target,'b'); assert.equal(events.at(-1).edge.data.nested.text,'before'); assert.equal(events.at(-1).frozen,true);
  await read('canvas.graphState.updateEdge("old", {data:{nested:{text:"after"}}})');
  assert.equal((await read('events')).at(-1).edge.data.nested.text,'before');
  await read('reset()'); await call('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:1});
  const touchStart = await center(source); const touchMove = await center(targetHandle);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...touchStart,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...touchMove,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  events = await read('events');
  assert.ok(events.some(e=>e.type==='connectStart' && e.pointerType==='touch'));
  assert.equal(events.at(-1).type,'connectEnd'); assert.equal(events.at(-1).outcome,'cancelled');
  assert.equal(events.at(-1).nativeType,'pointercancel'); assert.equal(events.at(-1).pointerType,'touch'); assert.equal(events.at(-1).identity,true);
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});await read('reset()');
  await read('canvas.setReconnectPolicy({reconnectAnchorMode:"vue-flow",reconnectRadius:10})');await read('canvas.graphState.updateEdge("old",{reconnectable:"target"})');
  const anchor=await evaluate(`(()=>{const c=window.connectionEventsFixture.canvas,r=c.getEdgeRoute('old'),source=document.querySelector('[data-reconnect-edge="old"][data-reconnect-endpoint="source"]'),target=document.querySelector('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]');return {source:getComputedStyle(source).display,target:getComputedStyle(target).display,x:+target.getAttribute('cx'),y:+target.getAttribute('cy'),route:r.target,side:r.targetSide}})()`);
  assert.equal(anchor.source,'none');assert.notEqual(anchor.target,'none');assert.equal(anchor.x,anchor.route.x+(anchor.side==='left'?-10:anchor.side==='right'?10:0));assert.equal(anchor.y,anchor.route.y+(anchor.side==='top'?-10:anchor.side==='bottom'?10:0));
  await click(await center('[data-reconnect-edge="old"][data-reconnect-endpoint="target"]'));assert.equal(await read('canvas.getConnectionState()?.reconnect?.endpoint'),'target');await read('canvas.graphState.updateEdge("old",{reconnectable:"source"})');assert.equal(await read('canvas.getConnectionState()'),null);assert.equal((await read('events')).at(-1).outcome,'cancelled');
  await read('reset(true)');await read('canvas.setReconnectPolicy({reconnectPresentation:"vue-flow",reconnectAnchorMode:"vue-flow",reconnectRadius:10})');
  const reconnectSelector='[data-reconnect-edge="old"][data-reconnect-endpoint="target"]';assert.equal(await evaluate(`document.querySelector(${JSON.stringify(reconnectSelector)}).getAttribute('fill')`),'transparent');
  const reconnectPoint=await center(reconnectSelector);await mouse('mouseMoved',reconnectPoint);await mouse('mousePressed',reconnectPoint,1);
  assert.equal(await read('canvas.getConnectionState()?.reconnect?.endpoint'),'target');assert.equal(await evaluate(`document.querySelector('.graphkit-canvas').hasPointerCapture(1)`),false,'A press alone must not take pointer capture.');
  await mouse('mouseMoved',{x:reconnectPoint.x-40,y:reconnectPoint.y},1);assert.equal(await evaluate(`document.querySelector('.graphkit-canvas').hasPointerCapture(1)`),true,'A started reconnect drag must take pointer capture.');
  await read('unsubscribe()');assert.equal(await read('canvas.getConnectionState()'),null);assert.equal(await evaluate(`document.querySelector('.graphkit-canvas').hasPointerCapture(1)`),false);assert.equal(await evaluate(`document.querySelector(${JSON.stringify(reconnectSelector)})`),null);await mouse('mouseReleased',reconnectPoint);
  await read('reset(true,true)');const customSource=await center(source),customTarget=await center(targetHandle);await mouse('mouseMoved',customSource);await mouse('mousePressed',customSource,1);await mouse('mouseMoved',customTarget,1);
  const context=await read('lineContexts.at(-1)');assert.equal(context.fromNode.id,'a');assert.equal(context.toNode.id,'c');assert.equal(context.fromHandle.side,'right');assert.equal(context.toHandle.side,'left');assert.equal(context.connectionStatus,'valid');assert.equal(context.fromPosition,'right');assert.equal(context.toPosition,'left');await mouse('mouseReleased',customTarget);assert.equal((await read('events')).at(-1).outcome,'proposed');
  console.log('Chromium connection events passed: pointer, click, keyboard reconnect, snapshot, controlled outcome and emulated touch cancellation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
