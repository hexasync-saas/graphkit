import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-edge-label-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    const host = document.querySelector('#canvas');
    window.resizeCanvas = createWorkflowCanvas(host, {nodes:[{id:'a', label:'A', position:{x:100,y:100}, width:240, height:160, selected:true, resizable:true, handles:[{id:'h',kind:'source',side:'top',position:{x:60,y:0}}]}],edges:[]}, {jumps:false,zIndexMode:'manual'});
`, resolveDir: root, sourcefile: 'edge-label-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/edge-label-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head>' + (process.env.NO_RESIZE_OBSERVER ? '<script>window.ResizeObserver=undefined</script>' : '') + '<link rel="stylesheet" href="/edge-label-fixture.css"><style>#canvas{width:900px;height:500px}</style></head><body><div id="canvas"></div><script type="module" src="/edge-label-fixture.js"></script></body></html>'));
  server = createServer((request, response) => { const path = request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--window-size=1200,900', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Edge label fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  await call('Page.enable');
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.resizeCanvas && document.querySelector('[data-resize-line=e]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Resize fixture did not load');
  const query = async () => evaluate(`(() => { const n=document.querySelector('[data-node-id=a]'); const line=n.querySelector('[data-resize-line=e]'); const handle=n.querySelector('[data-handle-id=h]'); const l=line.getBoundingClientRect(), h=handle.getBoundingClientRect(); return {width:window.resizeCanvas.getSnapshot().nodes[0].width, x:l.left+l.width/2, y:l.top+l.height*.25, hit:document.elementFromPoint(l.left+l.width/2,l.top+l.height*.25)?.getAttribute('data-resize-line'), handleHit:document.elementFromPoint(h.left+h.width/2,h.top+h.height/2)?.getAttribute('data-handle-id')}; })()`);
  assert.ok((await evaluate("document.querySelector('[data-resize-line=e]').getBoundingClientRect().width")) >= 23.9);
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const coarseDeadline = Date.now() + 10000; let coarseWidth = 0;
  while (Date.now() < coarseDeadline && coarseWidth < 43.9) { coarseWidth = await evaluate("document.querySelector('[data-resize-line=e]').getBoundingClientRect().width"); if (coarseWidth < 43.9) await new Promise(resolve => setTimeout(resolve, 25)); }
  assert.ok(coarseWidth >= 43.9, 'coarse pointer target must update after media change');
  await evaluate("document.querySelector('.graphkit-canvas').style.setProperty('--graphkit-resize-target','60px')");
  if (process.env.NO_RESIZE_OBSERVER) await evaluate('window.resizeCanvas.setViewport({x:0,y:0,zoom:1.01})');
  const tokenDeadline = Date.now() + 10000; let tokenWidth = 0;
  while (Date.now() < tokenDeadline && tokenWidth < 59.9) { tokenWidth = await evaluate("document.querySelector('[data-resize-line=e]').getBoundingClientRect().width"); if (tokenWidth < 59.9) await new Promise(resolve => setTimeout(resolve, 25)); }
  assert.ok(tokenWidth >= 59.9, 'resize target must follow token changes');
  await evaluate("document.querySelector('.graphkit-canvas').style.removeProperty('--graphkit-resize-target');window.resizeCanvas.setViewport({x:0,y:0,zoom:1})");
  await evaluate(`(() => { const n=document.querySelector('[data-node-id=a]'); const h=document.createElement('div'); h.dataset.touchContent=''; Object.assign(h.style,{position:'absolute',right:'0px',top:'40px',width:'20px',height:'20px',zIndex:'10'}); const shadow=h.attachShadow({mode:'closed'}); shadow.innerHTML='<button style="width:100%;height:100%">Action</button>'; n.append(h); })()`);
  for (const z of [1,.5,2]) {
    await evaluate(`window.resizeCanvas.setViewport({x:${z===2?-150:0},y:${z===2?-150:0},zoom:${z}})`);
    const probe = await evaluate(`(() => { const n=document.querySelector('[data-node-id=a]'), l=n.querySelector('[data-resize-line=e]').getBoundingClientRect(), r=n.getBoundingClientRect(), h=n.querySelector('[data-touch-content]').getBoundingClientRect(), hit=document.elementFromPoint(r.right+20,r.top+r.height*.75);return {line:l.toJSON(),node:r.toJSON(),contentRect:h.toJSON(),hit:hit?.outerHTML?.slice(0,300),width:l.width, outside:hit?.getAttribute('data-resize-line'), content:document.elementFromPoint(h.left+h.width/2,h.top+h.height/2)?.hasAttribute('data-touch-content')};})()`);
    assert.ok(probe.width >= 43.9, `coarse target at zoom ${z}`);
    if (z !== .5) { assert.equal(probe.outside, 'e'); assert.equal(probe.content, true); }
  }
  for (const z of [.5,1,2]) for (const side of ['n','e','s','w']) {
    await evaluate(`(() => {const g=window.resizeCanvas.getSnapshot();g.nodes=g.nodes.filter(n=>n.id==='a').map(n=>({...n,position:{x:100,y:100},width:240,height:160}));window.resizeCanvas.setGraph(g);window.resizeCanvas.setViewport({x:${z===2?-150:0},y:${z===2?-150:0},zoom:${z}})})()`);
    const hit = await evaluate(`(() => {const r=document.querySelector('[data-node-id=a]').getBoundingClientRect();const d='${side}';const x=d==='w'?r.left-35:d==='e'?r.right+35:r.left+r.width*.5;const y=d==='n'?r.top-35:d==='s'?r.bottom+35:r.top+r.height*.5;const e=document.elementFromPoint(x,y);return {x,y,target:e?.getAttribute('data-resize-line')||e?.getAttribute('data-resize-handle')||e?.tagName}})()`);
    assert.equal(hit.target,side, `touch target ${side} at zoom ${z}`);
    const dx=side==='e'?10:side==='w'?-10:0,dy=side==='s'?10:side==='n'?-10:0;
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:hit.x,y:hit.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:hit.x+dx,y:hit.y+dy,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const size=await evaluate(`window.resizeCanvas.getSnapshot().nodes[0].${side==='e'||side==='w'?'width':'height'}`);assert.equal(size,(side==='e'||side==='w'?240:160)+10/z);
  }
  await evaluate(`(() => { const g=window.resizeCanvas.getSnapshot();g.nodes=g.nodes.map(n=>({...n,position:{x:100,y:100},width:240,height:160}));window.resizeCanvas.setGraph(g);window.resizeCanvas.setViewport({x:0,y:0,zoom:1}) })()`);
  const touchBefore=await query();touchBefore.y=await evaluate("(() => { const r=document.querySelector('[data-resize-line=e]').getBoundingClientRect();return r.top+r.height*.75 })()");await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchBefore.x,y:touchBefore.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchBefore.x+20,y:touchBefore.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal((await query()).width,touchBefore.width+20); await evaluate("document.querySelector('[data-touch-content]').remove()"); await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  const beforePan = await query();
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:beforePan.x,y:beforePan.y,button:'left',buttons:1,clickCount:1});
  await evaluate('window.resizeCanvas.setViewport({x:20,y:0,zoom:1})');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:beforePan.x+1,y:beforePan.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:beforePan.x+1,y:beforePan.y,button:'left',buttons:0,clickCount:1});
  assert.equal((await query()).width,beforePan.width-19, 'Resize must follow pointer in flow coordinates after viewport pan');
  await evaluate('window.resizeCanvas.setViewport({x:0,y:0,zoom:1})');
  // A higher peer can appear while the pointer is captured. The active resize
  // must continue even though subsequent hit tests would select that peer.
  const beforeRankChange = await query();
  await evaluate("window.resizeCanvas.graphState.addNode({id:'rank-peer',label:'Peer',position:{x:340,y:100},width:100,height:160,zIndex:-1})");
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:beforeRankChange.x,y:beforeRankChange.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:beforeRankChange.x+5,y:beforeRankChange.y,button:'left',buttons:1});
  await evaluate("window.resizeCanvas.graphState.updateNode('rank-peer',{zIndex:100})");
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:beforeRankChange.x+20,y:beforeRankChange.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:beforeRankChange.x+20,y:beforeRankChange.y,button:'left',buttons:0,clickCount:1});
  const afterRankChange = await query();
  assert.equal(afterRankChange.width,beforeRankChange.width+20, 'Peer stacking changes must not interrupt an active resize');
  assert.notEqual(afterRankChange.hit,'e', 'The raised peer must win subsequent native hit tests');
  await evaluate("window.resizeCanvas.graphState.removeNode('rank-peer')");
  await evaluate("window.resizeCanvas.graphState.updateNode('a',{position:{x:100,y:100}})");
  const dragPoint = await evaluate(`(()=>{const r=document.querySelector('[data-node-id=a]').getBoundingClientRect();return{x:r.left+r.width*.3,y:r.top+r.height*.5}})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...dragPoint,button:'left',buttons:1,clickCount:1});
  await evaluate('window.resizeCanvas.setViewport({x:20,y:0,zoom:1})');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:dragPoint.x+5,y:dragPoint.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:dragPoint.x+5,y:dragPoint.y,button:'left',buttons:0,clickCount:1});
  assert.equal(await evaluate("window.resizeCanvas.getSnapshot().nodes[0].position.x"),85,'Node drag follows the pointer after a viewport pan');
  await evaluate("window.resizeCanvas.setViewport({x:0,y:0,zoom:1});window.resizeCanvas.graphState.updateNode('a',{position:{x:100,y:100}})");
  const before = await query(); assert.equal(before.hit, 'e'); assert.equal(before.handleHit, 'h');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:before.x,y:before.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.x+20,y:before.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:before.x+20,y:before.y,button:'left',buttons:0,clickCount:1});
  const after = await query(); assert.equal(after.width, before.width+20); assert.equal(after.handleHit,'h');
  await evaluate('window.resizeCanvas.setViewport({x:0,y:0,zoom:0.5})');
  const zoom = await query(); assert.equal(zoom.hit, 'e'); assert.equal(zoom.handleHit, 'h');
  await evaluate(`(() => { const graph=window.resizeCanvas.getSnapshot(); graph.nodes.push({id:'cover',label:'Cover',position:{x:340,y:100},width:100,height:160,zIndex:100}); window.resizeCanvas.setGraph(graph); })()`);
  const occluded = await query(); assert.notEqual(occluded.hit, 'e', 'Higher node must retain native hit priority');
  await evaluate(`(() => { const graph=window.resizeCanvas.getSnapshot(); graph.nodes=graph.nodes.filter(n=>n.id!=='cover').map(n=>({...n,selected:false,resizeVisible:true})); window.resizeCanvas.setGraph(graph); window.resizeEvents=[]; window.resizeCanvas.on('resize',e=>window.resizeEvents.push(e.outcome??e.type)); })()`);
  const visible = await query(); assert.equal(visible.hit,'e');
  await evaluate("document.querySelector('[data-resize-handle=e]').focus()");
  assert.equal(await evaluate("document.activeElement?.getAttribute('data-resize-handle')"),'e');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:visible.x,y:visible.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:visible.x+10,y:visible.y,button:'left',buttons:1});
  await evaluate("window.resizeCanvas.graphState.updateNode('a',{resizeVisible:false})");
  assert.equal(await evaluate("document.activeElement?.getAttribute('data-resize-handle')"),null);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:visible.x+10,y:visible.y,button:'left',buttons:0,clickCount:1});
  assert.ok((await evaluate('window.resizeEvents')).includes('cancelled')); assert.equal((await query()).width,visible.width);
  await evaluate("window.resizeCanvas.setViewport({x:0,y:0,zoom:1});window.resizeCanvas.graphState.updateNode('a',{position:{x:100,y:100}})");
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  const touchPoint = await evaluate(`(()=>{const r=document.querySelector('[data-node-id=a]').getBoundingClientRect();return{x:r.left+r.width*.3,y:r.top+r.height*.5}})()`);
  const firstTouch = dx => ({x:touchPoint.x+dx,y:touchPoint.y,id:1}); const secondTouch={x:touchPoint.x+50,y:touchPoint.y+20,id:2};
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[firstTouch(0)]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[firstTouch(10)]});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[firstTouch(10),secondTouch]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[firstTouch(30),secondTouch]});
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate("window.resizeCanvas.getSnapshot().nodes[0].position.x"),110,'A second touch stops further node movement');
  await evaluate("window.resizeCanvas.graphState.updateNode('a',{position:{x:100,y:100}})");
  const secondaryOrigin = await evaluate(`(()=>{const r=document.querySelector('[data-node-id=a]').getBoundingClientRect();return{x:r.left+r.width*.3,y:r.top+r.height*.5}})()`);
  const primary = dx => ({x:secondaryOrigin.x+dx,y:secondaryOrigin.y,id:1}); const secondary={x:secondaryOrigin.x+50,y:secondaryOrigin.y+20,id:2};
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[primary(0)]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[primary(10)]});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[primary(10),secondary]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[primary(10),{...secondary,x:secondary.x+10}]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{...secondary,x:secondary.x+10}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[primary(30)]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate("window.resizeCanvas.getSnapshot().nodes[0].position.x"),110,'Moving only the second touch still stops the original drag');
  await evaluate("window.resizeCanvas.graphState.updateNode('a',{position:{x:100,y:100}})");
  const panTouch=await evaluate(`(()=>{const r=document.querySelector('[data-node-id=a]').getBoundingClientRect(),c=document.querySelector('.graphkit-canvas').getBoundingClientRect();return{x:r.left+r.width*.3,y:r.top+r.height*.5,edge:c.right-4}})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:panTouch.x,y:panTouch.y,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:panTouch.edge,y:panTouch.y,id:1}]});
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await evaluate(`document.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!e.isPrimary)window.__panAtSecond=window.resizeCanvas.getViewport().x},{capture:true,once:true})`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:panTouch.edge,y:panTouch.y,id:1},{x:panTouch.edge-50,y:panTouch.y+20,id:2}]});
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const paused=await evaluate('window.resizeCanvas.getViewport().x');assert.equal(paused,await evaluate('window.__panAtSecond'),'Second touch pauses automatic pan');
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:panTouch.edge-50,y:panTouch.y+20,id:2}]});
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  assert.ok((await evaluate('window.resizeCanvas.getViewport().x'))<paused,'Automatic pan resumes after the second touch leaves');
  await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  console.log('Chromium resize target: mouse/coarse sizing, four touch sides, zoom, handle priority, stacking and cancellation passed.');
} finally {
  socket?.close(); chrome?.kill(); if (chrome && chrome.exitCode === null) await new Promise(resolve => chrome.once('exit', resolve)); if (server) await new Promise(resolve => server.close(resolve)); await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
