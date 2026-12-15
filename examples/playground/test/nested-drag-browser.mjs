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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-nested-drag-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/nested-drag-browser-fixture.ts')], outfile: join(root, 'test/nested-drag-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/nested-drag-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/nested-drag-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/help-parity.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Help parity demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Help fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.nested.canvas)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Stacking fixture did not load.');
  const evaluateBounds = () => evaluate(`Object.fromEntries(['outer','inner','a','b','s'].map(id => [id,window.nested.canvas.getNodeBounds(id)]))`);
  const before = await evaluateBounds();
  const expected = await evaluate('window.nested.planned({x:-50,y:0})');
  const node = await evaluate(`(() => { const r=document.querySelector('[data-node-id="a"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  assert.equal(await evaluate(`document.elementFromPoint(${node.x},${node.y})?.closest('[data-node-id]')?.dataset.nodeId`), 'a');
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...node});
  await call('Input.dispatchMouseEvent', {type:'mousePressed', ...node, button:'left', clickCount:1});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', x:node.x-50, y:node.y, button:'left', buttons:1});
  assert.equal((await evaluateBounds()).a.x,before.a.x-50, 'Geometry query reflects the live drag preview.');
  assert.equal(await evaluate(`window.nested.canvas.getSnapshot().nodes.find(n => n.id === 'a').position.x`), 20, 'Graph remains committed during pointer preview.');
  await call('Input.dispatchMouseEvent', {type:'mouseReleased', x:node.x-50, y:node.y, button:'left', clickCount:1});
  const after = await evaluateBounds();
  const withoutMeasurements = graph => ({ ...graph, nodes: graph.nodes.map(({ measured, ...node }) => node) });
  assert.deepEqual(withoutMeasurements(await evaluate('window.nested.canvas.getSnapshot()')), withoutMeasurements(expected), 'Standalone recursive planner matches the mounted canvas graph; DOM measurement is independently asynchronous.');
  assert.equal(after.a.x,before.a.x-50); assert.equal(after.b.x,before.b.x-50);
  assert.equal(after.s.x,before.s.x); assert.equal(after.inner.x,before.a.x-50); assert.equal(after.outer.x,after.inner.x);
  assert.equal(await evaluate("window.nested.proposals.filter(p=>p.changes.some(c=>c.type!=='dimensions')).length"),1); assert.deepEqual(await evaluate('window.nested.outcomes'),['committed']);
  await evaluate('window.nested.canvas.destroy();window.nested=window.nestedDrag(true);0');
  const controlledBefore = await evaluateBounds();
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...node}); await call('Input.dispatchMouseEvent', {type:'mousePressed', ...node, button:'left', clickCount:1});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', x:node.x-50, y:node.y, button:'left', buttons:1}); await call('Input.dispatchMouseEvent', {type:'mouseReleased', x:node.x-50, y:node.y, button:'left', clickCount:1});
  assert.deepEqual(await evaluateBounds(),controlledBefore); assert.equal(await evaluate("window.nested.proposals.filter(p=>p.changes.some(c=>c.type!=='dimensions')).length"),1);
  assert.deepEqual(await evaluate(`window.nested.proposals.find(p=>p.changes.some(c=>c.type!=='dimensions')).changes.map(c=>c.id).sort()`), ['a','b','inner','outer','s']); assert.deepEqual(await evaluate('window.nested.outcomes'),['proposed']);
  await evaluate('window.nested.canvas.destroy();window.geometry=window.mountGeometry(true);0');
  assert.equal(await evaluate("window.geometry.canvas.getNodeAbsoluteBounds('bounded').x"),200);
  assert.equal(await evaluate("window.geometry.canvas.getSnapshot().nodes[0].position.x"),1000);
  assert.equal(await evaluate("document.querySelector('[data-minimap-node=bounded] path, [data-minimap-node=bounded] rect').getAttribute('fill')"),'red');
  const bounded = await evaluate(`(() => { const r=document.querySelector('[data-node-id=bounded]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...bounded}); await call('Input.dispatchMouseEvent',{type:'mousePressed',...bounded,button:'left',clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:bounded.x-50,y:bounded.y,button:'left',buttons:1}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:bounded.x-50,y:bounded.y,button:'left',clickCount:1});
  assert.equal(await evaluate("window.geometry.canvas.getSnapshot().nodes[0].position.x"),1000); assert.ok(await evaluate("window.geometry.proposals.some(p=>p.changes.some(c=>c.position?.x===150 || c.patch?.position?.x===150))"));
  await evaluate("window.geometry.canvas.setNodeGeometryPolicy({nodeOrigin:[0.5,0],nodeExtent:null})");
  assert.equal(await evaluate("window.geometry.canvas.getNodeAbsoluteBounds('bounded').x"),950);
  await evaluate("window.geometry.canvas.setNodeGeometryPolicy({nodeOrigin:[0,0],nodeExtent:[[0,0],[300,200]]});window.geometry.canvas.setGraph({nodes:[{id:'bounded',label:'Bounded',selected:true,position:{x:1000,y:20},width:100,height:50,extent:[[0,0],[150,200]],style:{backgroundColor:'blue'}}],edges:[]});window.geometry.proposals.length=0");
  assert.equal(await evaluate("window.geometry.canvas.getNodeAbsoluteBounds('bounded').x"),50);
  assert.equal(await evaluate("document.querySelector('[data-minimap-node=bounded] path, [data-minimap-node=bounded] rect').getAttribute('fill')"),'blue');
  const tupleNode = await evaluate(`(() => { const r=document.querySelector('[data-node-id=bounded]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...tupleNode}); await call('Input.dispatchMouseEvent',{type:'mousePressed',...tupleNode,button:'left',clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:tupleNode.x-20,y:tupleNode.y,button:'left',buttons:1}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:tupleNode.x-20,y:tupleNode.y,button:'left',clickCount:1});
  assert.ok(await evaluate("window.geometry.proposals.some(p=>p.changes.some(c=>c.position?.x===30 || c.patch?.position?.x===30))"),'controlled node tuple drag proposes within its own extent');
  await evaluate(`window.geometry.canvas.setGraph({nodes:[{id:'bounded',label:'Bounded',position:{x:50,y:20},width:100,height:50,style:['background: red; color: white',[{backgroundColor:'blue'},null,'color: green !important']]}],edges:[]})`);
  assert.equal(await evaluate("document.querySelector('[data-node-id=bounded]').style.color"),'green'); assert.equal(await evaluate("document.querySelector('[data-node-id=bounded]').style.getPropertyPriority('color')"),'important');
  assert.equal(await evaluate("document.querySelector('[data-minimap-node=bounded] path, [data-minimap-node=bounded] rect').getAttribute('fill')"),'red');
  await evaluate(`window.geometry.canvas.setGraph({nodes:[{id:'bounded',label:'Bounded',position:{x:50,y:20},width:100,height:50,style:'background-color: green'}],edges:[]})`);
  assert.equal(await evaluate("document.querySelector('[data-node-id=bounded]').style.color"),''); assert.equal(await evaluate("document.querySelector('[data-minimap-node=bounded] path, [data-minimap-node=bounded] rect').getAttribute('fill')"),'green');
  await evaluate(`window.geometry.canvas.setGraph({nodes:[{id:'bounded',label:'Bounded',position:{x:50,y:20},width:100,height:50,style:'color: red !important; color: blue'}],edges:[]})`);
  assert.equal(await evaluate(`(() => {const probe=document.createElement('div');probe.style.cssText='color: red !important; color: blue';return document.querySelector('[data-node-id=bounded]').style.color === probe.style.color && document.querySelector('[data-node-id=bounded]').style.getPropertyPriority('color') === probe.style.getPropertyPriority('color')})()`),true,'string declaration precedence matches native CSS');
  await evaluate(`window.geometry.canvas.setGraph({nodes:[{id:'bounded',label:'Bounded',position:{x:50,y:20},width:100,height:50,style:{backgroundColor:['red',['not-a-color']],'--markup':'url("data:image/svg+xml,<svg></svg>")'}}],edges:[]})`);
  assert.equal(await evaluate("document.querySelector('[data-node-id=bounded]').style.backgroundColor"),'red'); assert.ok(await evaluate("document.querySelector('[data-node-id=bounded]').style.getPropertyValue('--markup').includes('<svg>')"));
  assert.equal(await evaluate("document.querySelector('[data-minimap-node=bounded] path, [data-minimap-node=bounded] rect').getAttribute('fill')"),'red');
  console.log('Nested multi-node drag: recursive expansion, sibling bounds, origin and controlled proposal passed.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
