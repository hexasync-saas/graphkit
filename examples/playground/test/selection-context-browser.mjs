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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-selection-context-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/selection-context-browser-fixture.ts')], outfile: join(root, 'test/selection-context-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/selection-context-browser-fixture.css"></head><body><main id="first" style="width:600px;height:220px"></main><main id="second" style="width:600px;height:220px"></main><script type="module" src="/dist/selection-context-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/selection-context.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Selection context demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Selection context fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.selectionContextFixture && document.querySelector('[data-node-id=a]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Selection context fixture did not finish loading.');
  const read = expression => evaluate(`window.selectionContextFixture.${expression}`);
  const center = selector => evaluate(`(() => { const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  const rightClick = async position => { await call('Input.dispatchMouseEvent',{type:'mouseMoved',...position}); await call('Input.dispatchMouseEvent',{type:'mousePressed',...position,button:'right',buttons:2,clickCount:1}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',...position,button:'right',buttons:0,clickCount:1}); };
  const rootRect = await evaluate("(() => { const r=document.querySelector('#first .graphkit-canvas').getBoundingClientRect(); return {x:r.x,y:r.y}; })()");
  await rightClick(await center('#first [data-node-id=a]')); let events=await read('a.events'); assert.equal(events.length,1); assert.deepEqual(events[0].ids,['a','b']); assert.equal(events[0].date,1000);
  await rightClick({x:rootRect.x+150,y:rootRect.y+55}); assert.equal((await read('a.events')).length,2,'Pane inside selection bounds must emit once.');
  await rightClick({x:rootRect.x+550,y:rootRect.y+150}); assert.equal((await read('a.events')).length,2,'Pane outside selection bounds must not emit.');
  await evaluate("document.querySelector('#first [data-node-id=a]').focus()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8});
  events=await read('a.events'); assert.equal(events.length,3,'Shift+F10 must emit once.'); assert.deepEqual(events[2].ids,['a','b']);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ContextMenu',code:'ContextMenu',windowsVirtualKeyCode:93}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ContextMenu',code:'ContextMenu',windowsVirtualKeyCode:93});
  assert.equal((await read('a.events')).length,4,'ContextMenu key must emit once.');
  await rightClick(await center('#first input')); assert.equal((await read('a.events')).length,4,'Input pointer context must stay native.');
  await evaluate("document.querySelector('#first input').focus()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'F10',code:'F10',windowsVirtualKeyCode:121,modifiers:8});
  assert.equal((await read('a.events')).length,4,'Input context menu must stay native.');
  await read("a.canvas.graphState.addSelectedNodes(['c'])"); await rightClick(await center('#first [data-node-id=c]')); assert.equal((await read('a.events')).length,4,'Unaccepted controlled proposal must not alter selection.');
  await rightClick(await center('#second [data-node-id=a]')); assert.equal((await read('b.events')).length,1); assert.equal((await read('a.events')).length,4); assert.equal(await evaluate('window.selectionContextFixture.a.instance() === window.selectionContextFixture.b.instance()'),false);
  await read("a.canvas.setGesturePolicy({selectionThresholdMode:'vue-flow',paneDragThreshold:10,selectionMode:'partial'})");
  const start={x:rootRect.x+19,y:rootRect.y+29},end={x:rootRect.x+21,y:rootRect.y+31};
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...start,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1,modifiers:8});assert.equal((await read('a.gestures')).length,0);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...end,button:'left',buttons:1,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...end,button:'left',buttons:0,clickCount:1,modifiers:8});
  const gesture=await read('a.gestures');assert.equal(gesture[0].phase,'start');assert.equal(gesture[0].nativeType,'pointermove');assert.ok(gesture.every(event=>event.nativeType ? event.trusted : event.phase==='progress'));assert.equal(gesture.at(-1).outcome,'proposed');
  for(const controlled of [false,true]) {
    await evaluate(`(()=>{window.__sourceSelection=window.selectionContextFixture.sourceSelection(${controlled});document.querySelector('#source-selection-host').scrollIntoView({block:'center',behavior:'instant'});return true})()`);await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
    const node=await center('#source-selection-host [data-node-id="a"]');await call('Input.dispatchMouseEvent',{type:'mouseMoved',...node});await call('Input.dispatchMouseEvent',{type:'mousePressed',...node,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...node,button:'left',buttons:0,clickCount:1});assert.deepEqual(await evaluate('window.__sourceSelection.changes'),['nodes:1','edges:1']);
    await evaluate(`document.querySelector('#source-selection-host [data-edge-hit="e"]').focus({preventScroll:true})`);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.deepEqual((await evaluate('window.__sourceSelection.changes')).slice(-2),controlled?['edges:0','nodes:0']:['edges:1','nodes:1']);
    await evaluate('window.__sourceSelection.reset()');const r=await evaluate(`(()=>{const r=document.querySelector('#source-selection-host .graphkit-canvas').getBoundingClientRect();return{x:r.left,y:r.top}})()`),start={x:r.x+5,y:r.y+5},end={x:r.x+120,y:r.y+120};await call('Input.dispatchMouseEvent',{type:'mouseMoved',...start,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mouseMoved',...end,button:'left',buttons:1,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...end,button:'left',buttons:0,clickCount:1,modifiers:8});
    const observed=await evaluate('window.__sourceSelection.changes');assert.deepEqual(observed,['edges:1','nodes:1',controlled?'edges:0':'edges:1'],JSON.stringify({observed,phases:await evaluate('window.__sourceSelection.phases'),viewport:await evaluate('window.__sourceSelection.canvas.getViewport()'),bounds:await evaluate('window.__sourceSelection.canvas.getNodeBounds("a")'),scroll:await evaluate('window.scrollY'),start,end}));const phases=await evaluate('window.__sourceSelection.phases');assert.equal(phases.at(-1).outcome,controlled?'proposed':'committed');assert.ok(phases.every(event=>event.trusted));await evaluate('window.__sourceSelection.dispose()');
  }
  for (const controlled of [false,true]) {
    await evaluate(`(()=>{window.__threshold=window.selectionContextFixture.sourceSelection(${controlled});window.__threshold.canvas.setGesturePolicy({selectionOnDrag:true,panOnDrag:false,paneDragThreshold:10,selectionThresholdMode:'vue-flow'});document.querySelector('#source-selection-host').scrollIntoView({block:'center',behavior:'instant'});return true})()`);
    const p=await evaluate(`(()=>{const r=document.querySelector('#source-selection-host .graphkit-canvas').getBoundingClientRect();return{x:r.left+500,y:r.top+200}})()`);
    await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});
    await evaluate("window.__threshold.canvas.setViewport({x:100,y:0,zoom:1})");
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+1,y:p.y,button:'left',buttons:1});
    assert.deepEqual(await evaluate('window.__threshold.phases'),[],'A viewport change must not cross the pointer threshold');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+11,y:p.y,button:'left',buttons:1});
    assert.equal((await evaluate('window.__threshold.phases'))[0]?.phase,'start');
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+11,y:p.y,button:'left',buttons:0,clickCount:1});
    await evaluate("window.__threshold.reset();window.__threshold.canvas.setViewport({x:0,y:0,zoom:1})");
    await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
    await evaluate("window.__threshold.canvas.setViewport({x:100,y:0,zoom:1})");
    await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+1,y:p.y,id:1}]});
    assert.deepEqual(await evaluate('window.__threshold.phases'),[],'Touch must also stay pending below its screen threshold');
    await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    assert.deepEqual(await evaluate('window.__threshold.phases'),[],'Cancelling a pending touch must not publish a gesture');
    await call('Emulation.setTouchEmulationEnabled',{enabled:false});
    await evaluate('window.__threshold.dispose()');
  }
  console.log('Chromium selection context passed: native pointer/keyboard, bounds, input, snapshots, controlled state and instance isolation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
