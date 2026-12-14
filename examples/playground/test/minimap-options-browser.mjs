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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-minimap-options-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/minimap-options-browser-fixture.ts')], outfile: join(root, 'test/minimap-options-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/minimap-options-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><main id="canvas2" style="width:600px;height:300px"></main><div style="height:1600px"></div><script type="module" src="/dist/minimap-options-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/minimap-options.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Minimap options demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Minimap options fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.minimapOptionsFixture && document.querySelector('#canvas2 .graphkit-minimap'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Minimap options fixture did not finish loading.');
  const nodePoint = await evaluate(`(() => { const n=document.querySelector('#canvas [data-minimap-node="a"]'); window.__stableMinimapNode=n; window.__minimapHover=[]; n.addEventListener('pointerenter',e=>window.__minimapHover.push(['enter',e.isTrusted])); n.addEventListener('pointerleave',e=>window.__minimapHover.push(['leave',e.isTrusted])); const r=n.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:nodePoint.x,y:nodePoint.y});
  assert.deepEqual(await evaluate('window.__minimapHover'),[['enter',true]]);
  await evaluate('window.minimapOptionsFixture.a.setViewport({x:5,y:0,zoom:1})');
  assert.equal(await evaluate("window.__stableMinimapNode===document.querySelector('#canvas [data-minimap-node=\"a\"]')"),true,'Pan must preserve built-in minimap node identity');
  assert.deepEqual(await evaluate('window.__minimapHover'),[['enter',true]],'Pan must not detach the hovered node');
  await evaluate('window.minimapOptionsFixture.a.setViewport({x:0,y:0,zoom:1})');

  const read = expression => evaluate(`window.minimapOptionsFixture.${expression}`);
  const map = '#canvas .graphkit-minimap'; const other = '#canvas2 .graphkit-minimap';
  const attr = (selector,name) => evaluate(`document.querySelector(${JSON.stringify(selector)}).getAttribute(${JSON.stringify(name)})`);
  await evaluate(`document.querySelector(${JSON.stringify(map)}).focus()`);
  const priorOutline=await attr(`${map} [data-minimap-node="a"] path`,'d');
  await read(`a.setMinimapOptions({width:260,height:160,pannable:false,zoomable:false,nodeColor:'rgb(255, 0, 0)',nodeStrokeColor:'blue',nodeStrokeWidth:3,nodeBorderRadius:0,bgColor:'rgb(0, 255, 0)',maskColor:'rgba(0, 0, 0, 0.4)',maskStrokeColor:'red',maskStrokeWidth:4,maskBorderRadius:5,label:'Bản đồ quy trình'})`);
  const geometry=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(map)}),r=e.getBoundingClientRect(),box=e.querySelector('svg').getAttribute('viewBox').split(' ').map(Number);return {width:r.width,height:r.height,aspect:box[2]/box[3]}})()`);assert.ok(geometry.width>=260&&geometry.height>=160);assert.ok(Math.abs(geometry.aspect-260/160)<1e-8);
  assert.notEqual(await attr(`${map} [data-minimap-node="a"] path`,'d'),priorOutline);assert.equal(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(map)})).backgroundColor`),'rgb(0, 255, 0)');
  assert.equal(await evaluate(`document.activeElement === document.querySelector(${JSON.stringify(map)})`),true);
  assert.equal(await attr(`${map} [data-minimap-node="a"] path`,'fill'),'rgb(255, 0, 0)');
  assert.equal(await attr(`${map} [data-minimap-node="a"] path`,'stroke'),'blue');
  assert.equal(await attr(`${map} [data-minimap-node="a"] path`,'stroke-width'),'3');
  assert.equal(await attr(`${map} [data-minimap-mask]`,'fill'),'rgba(0, 0, 0, 0.4)');
  assert.equal(await attr(`${map} [data-minimap-viewport]`,'stroke'),'red');
  assert.equal(await attr(`${map} [data-minimap-viewport]`,'stroke-width'),'4'); assert.equal(await attr(`${map} [data-minimap-viewport]`,'rx'),'5');
  assert.equal(await attr(map,'aria-label'),'Bản đồ quy trình');
  await evaluate(`(()=>{window.__minimapDiagnostics=[];const root=document.querySelector(${JSON.stringify(map)});for(const type of ['wheel','pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend'])window.addEventListener(type,event=>{const item={type:event.type,time:performance.now(),trusted:event.isTrusted,target:event.target?.className?.baseVal??event.target?.className??event.target?.nodeName,tag:event.target?.nodeName,canvas:event.target?.closest?.('[id^=canvas]')?.id,inside:root.contains(event.target),rootConnected:root.isConnected,sameRoot:root===document.querySelector(${JSON.stringify(map)}),x:event.clientX,y:event.clientY,scrollY:window.scrollY,prevented:event.defaultPrevented,viewport:window.minimapOptionsFixture.a.getViewport()};window.__minimapDiagnostics.push(item);queueMicrotask(()=>item.afterPrevented=event.defaultPrevented)},true)})()`);
  assert.notEqual(await attr(`${other} [data-minimap-node="a"] path`,'fill'),'rgb(255, 0, 0)');
  const before=await read('a.getViewport()'); const secondBefore=await read('b.getViewport()');
  const center=await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(map)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  const mouse=(type,buttons=0)=>call('Input.dispatchMouseEvent',{type,...center,button:'left',buttons,clickCount:1});
  await mouse('mouseMoved'); await mouse('mousePressed',1); await mouse('mouseReleased');
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',...center,deltaX:0,deltaY:300});
  await new Promise(resolve=>setTimeout(resolve,150));
  assert.deepEqual(await read('a.getViewport()'),before); assert.deepEqual(await read('b.getViewport()'),secondBefore);
  assert.ok(await evaluate('window.scrollY')>0,'Disabled wheel should allow the page to scroll.');
  await evaluate('window.scrollTo(0,0)'); await evaluate(`document.querySelector(${JSON.stringify(map)}).focus()`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});
  await new Promise(resolve=>setTimeout(resolve,150)); assert.deepEqual(await read('a.getViewport()'),before);
  assert.ok(await evaluate('window.scrollY')>0,'Disabled pan key should retain page behavior.');
  await evaluate('window.scrollTo(0,0)');
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const touchPoint=await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(map)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height*.8};})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...touchPoint,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchPoint.x,y:touchPoint.y-80,id:1}]});
  await evaluate(`(()=>{window.__touchScrollEnd=new Promise(resolve=>window.addEventListener('scrollend',resolve,{once:true}));return true})()`);
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await evaluate(`Promise.race([window.__touchScrollEnd,new Promise((_,reject)=>setTimeout(()=>reject(Error('Touch scrolling did not settle')),5000))])`);
  assert.ok(await evaluate('window.scrollY')>0,'Disabled minimap pan should allow page touch scrolling.');
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  await evaluate('window.scrollTo(0,0)'); await read(`a.setMinimapOptions({pannable:true,zoomable:true,nodeColor:'green',label:'Workflow overview'})`);
  assert.equal(await attr(`${map} [data-minimap-node="a"] path`,'fill'),'green');
  const center2=await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(map)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...center2});
  assert.equal(await evaluate(`!!document.elementFromPoint(${center2.x},${center2.y})?.closest(${JSON.stringify(map)})`),true,'Wheel point must hit the minimap after touch scrolling.');
  await evaluate(`(()=>{window.__minimapWheel=new Promise(resolve=>document.querySelector(${JSON.stringify(map)}).addEventListener('wheel',resolve,{once:true}));return true})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',...center2,deltaX:0,deltaY:-100});
  try { await evaluate(`Promise.race([window.__minimapWheel,new Promise((_,reject)=>setTimeout(()=>reject(Error('Minimap did not receive wheel')),5000))])`); }
  catch (error) { console.error('Wheel delivery diagnostics:',JSON.stringify({center2,scrollY:await evaluate('window.scrollY'),events:await evaluate('window.__minimapDiagnostics')}));throw error; }
  const wheelAfter=await read('a.getViewport()');const wheelEvidence=await evaluate('window.__minimapDiagnostics.filter(e=>e.type==="wheel").at(-1)');if(wheelAfter.zoom===before.zoom||!wheelEvidence?.inside)console.error('Wheel failure diagnostics:',JSON.stringify({before,wheelAfter,center2,scrollY:await evaluate('window.scrollY'),events:await evaluate('window.__minimapDiagnostics')}));assert.equal(wheelEvidence?.trusted,true);assert.equal(wheelEvidence?.inside,true,'Trusted wheel must actually target the minimap.');assert.notEqual(wheelAfter.zoom,before.zoom); assert.deepEqual(await read('b.getViewport()'),secondBefore);
  await read('a.setViewportPolicy({minZoom:0.9,maxZoom:1.15})');
  for (const [delta, expected] of [[-1000,1.15],[1000,0.9]]) {
    const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(map)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await evaluate(`(()=>{window.__minimapWheel=new Promise(resolve=>document.querySelector(${JSON.stringify(map)}).addEventListener('wheel',resolve,{once:true}));return true})()`);
    await call('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:delta});await evaluate(`Promise.race([window.__minimapWheel,new Promise((_,reject)=>setTimeout(()=>reject(Error('Minimap did not receive bounded wheel')),5000))])`);
    assert.equal((await evaluate('window.__minimapDiagnostics.filter(e=>e.type==="wheel").at(-1)')).inside,true);assert.equal((await read('a.getViewport()')).zoom,expected);
  }
  const afterZoom=await read('a.getViewport()'); await evaluate(`document.querySelector(${JSON.stringify(map)}).focus()`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  assert.notEqual((await read('a.getViewport()')).x,afterZoom.x);
  await read(`b.setMinimapOptions({geometryMode:'vue-flow',offsetScale:5})`);await read('b.setViewport({x:-40,y:-30,zoom:1.5})');
  await evaluate(`document.querySelector(${JSON.stringify(other)}).scrollIntoView({block:'center',behavior:'instant'})`);await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
  const sourceGeometry=await evaluate(`(()=>{const root=document.querySelector(${JSON.stringify(other)}),svg=root.querySelector('svg'),r=svg.getBoundingClientRect(),p=new DOMPoint(r.left+20,r.top+30).matrixTransform(svg.getScreenCTM().inverse()),pane=root.closest('.graphkit-canvas'),mask=svg.querySelector('[data-minimap-viewport]'),visible={x:+mask.getAttribute('x'),y:+mask.getAttribute('y'),width:+mask.getAttribute('width'),height:+mask.getAttribute('height')},nodes=[...svg.querySelectorAll('[data-minimap-node] > path:first-child')].map(path=>{const b=path.getBBox();return {x:b.x,y:b.y,width:b.width,height:b.height}});return{width:root.style.width,height:root.style.height,viewBox:svg.getAttribute('viewBox').split(' ').map(Number),visible,nodes,point:{x:r.left+20,y:r.top+30},flow:{x:p.x,y:p.y},pane:{width:pane.clientWidth,height:pane.clientHeight}}})()`);
  assert.equal(sourceGeometry.width,'200px');assert.equal(sourceGeometry.height,'150px');
  {const boxes=[sourceGeometry.visible,...sourceGeometry.nodes],left=Math.min(...boxes.map(b=>b.x)),top=Math.min(...boxes.map(b=>b.y)),right=Math.max(...boxes.map(b=>b.x+b.width)),bottom=Math.max(...boxes.map(b=>b.y+b.height)),width=right-left,height=bottom-top,scale=Math.max(width/200,height/150),offset=scale*5;const expected=[left-(scale*200-width)/2-offset,top-(scale*150-height)/2-offset,scale*200+2*offset,scale*150+2*offset];sourceGeometry.viewBox.forEach((value,index)=>assert.ok(Math.abs(value-expected[index])<.01,`source viewBox ${JSON.stringify({sourceGeometry,expected})}`));}
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...sourceGeometry.point});await call('Input.dispatchMouseEvent',{type:'mousePressed',...sourceGeometry.point,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...sourceGeometry.point,button:'left',buttons:0,clickCount:1});
  const sourceViewport=await read('b.getViewport()');assert.ok(Math.abs(sourceViewport.x-(sourceGeometry.pane.width/2-sourceGeometry.flow.x*1.5))<.01,JSON.stringify({sourceGeometry,sourceViewport}));assert.ok(Math.abs(sourceViewport.y-(sourceGeometry.pane.height/2-sourceGeometry.flow.y*1.5))<.01,JSON.stringify({sourceGeometry,sourceViewport}));
  await read(`b.setMinimapOptions({interactionMode:'vue-flow'})`);await read('b.setViewport({x:-40,y:-30,zoom:1.5})');
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(other)}).style.touchAction`),'auto');await read('b.setMinimapOptions({pannable:true,zoomable:true})');
  const dragInfo=await evaluate(`(()=>{const root=document.querySelector(${JSON.stringify(other)}),svg=root.querySelector('svg'),rect=svg.getBoundingClientRect(),box=svg.getAttribute('viewBox').split(' ').map(Number);return{x:rect.left+60,y:rect.top+60,scale:box[2]/210}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:dragInfo.x,y:dragInfo.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:dragInfo.x,y:dragInfo.y,button:'left',buttons:1,clickCount:1});assert.deepEqual(await read('b.getViewport()'),{x:-40,y:-30,zoom:1.5});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:dragInfo.x+10,y:dragInfo.y+5,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:dragInfo.x+10,y:dragInfo.y+5,button:'left',buttons:0,clickCount:1});
  const sourcePan=await read('b.getViewport()');assert.ok(Math.abs(sourcePan.x-(-40-10*dragInfo.scale*1.5))<.01,JSON.stringify({dragInfo,sourcePan}));assert.ok(Math.abs(sourcePan.y-(-30-5*dragInfo.scale*1.5))<.01);
  await evaluate(`(()=>{window.__sourceWheel=new Promise(resolve=>document.querySelector(${JSON.stringify(other)}).addEventListener('wheel',resolve,{once:true}));return true})()`);await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:dragInfo.x+10,y:dragInfo.y+5,deltaX:0,deltaY:-100});await evaluate(`Promise.race([window.__sourceWheel,new Promise((_,reject)=>setTimeout(()=>reject(Error('Source minimap did not receive wheel')),5000))])`);
  const sourceZoom=await read('b.getViewport()');assert.ok(Math.abs(sourceZoom.zoom-1.5*2**.2)<1e-9);assert.ok(Math.abs((sourceGeometry.pane.width/2-sourceZoom.x)/sourceZoom.zoom-(sourceGeometry.pane.width/2-sourcePan.x)/sourcePan.zoom)<.01);
  const touchSource=await evaluate(`(()=>{const svg=document.querySelector(${JSON.stringify(other)}).querySelector('svg'),r=svg.getBoundingClientRect(),box=svg.getAttribute('viewBox').split(' ').map(Number);return{x:r.left+80,y:r.top+80,scale:box[2]/210}})()`);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchSource.x,y:touchSource.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchSource.x+12,y:touchSource.y+6,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  const afterTouch=await read('b.getViewport()');assert.ok(Math.abs(afterTouch.x-(sourceZoom.x-12*touchSource.scale*sourceZoom.zoom))<.05,JSON.stringify({touchSource,sourceZoom,afterTouch}));assert.ok(Math.abs(afterTouch.y-(sourceZoom.y-6*touchSource.scale*sourceZoom.zoom))<.05);
  await read('b.setViewportPolicy({minZoom:0.9,maxZoom:1.8})');for(const [delta,expected] of [[-1000,1.8],[1000,.9]]){await evaluate(`(()=>{window.__sourceWheel=new Promise(resolve=>document.querySelector(${JSON.stringify(other)}).addEventListener('wheel',resolve,{once:true}));return true})()`);await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:touchSource.x,y:touchSource.y,deltaX:0,deltaY:delta});await evaluate(`Promise.race([window.__sourceWheel,new Promise((_,reject)=>setTimeout(()=>reject(Error('Source bounded wheel missing')),5000))])`);assert.equal((await read('b.getViewport()')).zoom,expected);}
  await evaluate(`(()=>{window.__controlledMinimap=window.minimapOptionsFixture.controlled();document.querySelector('#controlled-minimap-test .graphkit-minimap').scrollIntoView({block:'center',behavior:'instant'});return true})()`);await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');
  const controlledPoint=await evaluate(`(()=>{const r=document.querySelector('#controlled-minimap-test .graphkit-minimap').getBoundingClientRect();return{x:r.left+60,y:r.top+60}})()`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...controlledPoint});await call('Input.dispatchMouseEvent',{type:'mousePressed',...controlledPoint,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:controlledPoint.x+10,y:controlledPoint.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:controlledPoint.x+10,y:controlledPoint.y,button:'left',buttons:0,clickCount:1});
  assert.deepEqual(await evaluate('window.__controlledMinimap.canvas.getViewport()'),{x:0,y:0,zoom:1});assert.ok((await evaluate('window.__controlledMinimap.proposals')).length>0);await evaluate('window.__controlledMinimap.dispose()');
  assert.deepEqual(await read('zeroNodes()'),{hidden:true,fallback:'var(--graphkit-minimap-node, var(--bh-diagram-node-fill))',ready:'red'});
  assert.deepEqual(await read('nodeShape()'),{legacy:'path',source:{tag:'rect',x:10,y:15,width:40,height:30,rx:5,ry:5,center:true,corner:false,selected:true,focused:true},updated:3,restored:'path',focused:true});
  await evaluate('window.__captureGesture=window.minimapOptionsFixture.captureGesture()');
  const gesturePoint=await evaluate('(()=>{const r=window.__captureGesture.root.getBoundingClientRect();return {x:r.x+30,y:r.y+30}})()');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...gesturePoint});await call('Input.dispatchMouseEvent',{type:'mousePressed',...gesturePoint,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:gesturePoint.x+1,y:gesturePoint.y,buttons:1,button:'left'});
  await evaluate('window.__captureGesture.transfer()');await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:gesturePoint.x+10,y:gesturePoint.y,buttons:1,button:'left'});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:gesturePoint.x+10,y:gesturePoint.y,buttons:0,button:'left',clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...gesturePoint,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:gesturePoint.x+10,y:gesturePoint.y,buttons:1,button:'left'});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:gesturePoint.x+10,y:gesturePoint.y,buttons:0,button:'left',clickCount:1});
  assert.equal(await evaluate('window.__captureGesture.proposals.length'),2,'A new gesture must work after pointer capture is transferred.');await evaluate('window.__captureGesture.dispose()');
  await evaluate('window.__captureGesture=window.minimapOptionsFixture.captureGesture()');await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:3});
  const touchA={x:gesturePoint.x,y:gesturePoint.y,id:1},touchB={x:gesturePoint.x+40,y:gesturePoint.y,id:2},touchC={x:gesturePoint.x+80,y:gesturePoint.y,id:3};
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchA]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchA,touchB]});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchA,touchB,touchC]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touchA,{...touchB,x:touchB.x+10},touchC]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...touchA,x:touchA.x+10},{...touchB,x:touchB.x+10},touchC]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{...touchA,x:touchA.x+10}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...touchB,x:touchB.x+20},touchC]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{...touchB,x:touchB.x+20}]});const beforeThird=await evaluate('window.__captureGesture.proposals.length');
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...touchC,x:touchC.x+10}]});await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve(true)))');assert.ok(await evaluate('window.__captureGesture.proposals.length')>beforeThird,`Third touch continues after the first two leave: ${JSON.stringify(await evaluate('window.__captureGesture.events'))}`);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const multi=await evaluate('window.__captureGesture.proposals');assert.ok(multi.length>=2,JSON.stringify(multi));assert.ok(multi.some(value=>value.x<0));assert.ok(multi.every(value=>value.zoom===1));
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});await evaluate('window.__captureGesture.dispose()');
  const narrow = await evaluate(`(async()=>{
    const host=document.querySelector('#canvas');host.style.width='180px';host.style.height='80px';
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const canvas=host.querySelector('.graphkit-canvas');const minimap=host.querySelector('.graphkit-minimap');const a=canvas.getBoundingClientRect(),b=minimap.getBoundingClientRect();
    return {inside:b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom,visible:!minimap.hidden,width:b.width,height:b.height};
  })()`);
  assert.equal(narrow.inside,true,`Minimap must fit the small canvas: ${JSON.stringify(narrow)}`);assert.equal(narrow.visible,true);assert.ok(narrow.width>0&&narrow.height>0);
  console.log('Chromium minimap options passed: live styles/label, disabled input page behavior, focus and two-canvas isolation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
