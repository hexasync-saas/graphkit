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
    window.autoPanCanvas=createWorkflowCanvas(document.querySelector('#canvas'),{nodes:[{id:'a',label:'A',position:{x:100,y:100},width:120,height:80,selected:true,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]},{jumps:false});
`, resolveDir: root, sourcefile: 'edge-label-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/edge-label-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/edge-label-fixture.css"><style>#canvas{width:900px;height:500px}</style></head><body><div id="canvas"></div><script type="module" src="/edge-label-fixture.js"></script></body></html>'));
  server = createServer((request, response) => { const path = request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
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
  let ready=false;
  while(!ready && Date.now()<timeout){try{ready=await evaluate("!!window.autoPanCanvas && !!document.querySelector('[data-node-id=a]')")}catch{}if(!ready)await new Promise(r=>setTimeout(r,50));}
  assert.ok(ready);
  await evaluate("window.autoPanCanvas.setViewport({x:0,y:0,zoom:1});window.autoPanCanvas.setAutoPanPolicy({node:{enabled:false}})");
  const points=await evaluate(`(()=>{const n=document.querySelector('[data-node-id=a]').getBoundingClientRect(),r=document.querySelector('.graphkit-canvas').getBoundingClientRect();return {x:n.left+n.width/2,y:n.top+n.height/2,edge:r.right-5};})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:points.x,y:points.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:points.edge,y:points.y,button:'left',buttons:1});
  await new Promise(r=>setTimeout(r,120));assert.equal(await evaluate('window.autoPanCanvas.getViewport().x'),0);
  await evaluate("window.autoPanCanvas.setAutoPanPolicy({node:{enabled:true,speed:3}})");
  await new Promise(r=>setTimeout(r,120));assert.ok(await evaluate('window.autoPanCanvas.getViewport().x')<0);
  await evaluate("window.autoPanCanvas.setAutoPanPolicy({node:{enabled:false}})");
  const stopped=await evaluate('window.autoPanCanvas.getViewport().x');await new Promise(r=>setTimeout(r,100));assert.equal(await evaluate('window.autoPanCanvas.getViewport().x'),stopped);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:points.edge,y:points.y,button:'left',buttons:0,clickCount:1});
  await evaluate("window.autoPanCanvas.setViewport({x:0,y:0,zoom:1});window.autoPanCanvas.setAutoPanPolicy({selection:{enabled:false}})");
  const pane=await evaluate(`(()=>{const r=document.querySelector('.graphkit-canvas').getBoundingClientRect();return {x:r.left+30,y:r.top+30,edge:r.right-5}})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:pane.x,y:pane.y,button:'left',buttons:1,clickCount:1,modifiers:8});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:pane.edge,y:pane.y+50,button:'left',buttons:1,modifiers:8});
  await new Promise(r=>setTimeout(r,100));assert.equal(await evaluate('window.autoPanCanvas.getViewport().x'),0);
  await evaluate("window.autoPanCanvas.setAutoPanPolicy({selection:{enabled:true,speed:4}})");
  await new Promise(r=>setTimeout(r,120));assert.ok(await evaluate('window.autoPanCanvas.getViewport().x')<0);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:pane.edge,y:pane.y+50,button:'left',buttons:0,clickCount:1,modifiers:8});
  await evaluate(`(()=>{window.autoPanCanvas.setGraph({nodes:[{id:'a',label:'A',position:{x:100,y:100},width:120,height:80,selected:true,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]});window.autoPanCanvas.setViewport({x:0,y:0,zoom:1});window.autoPanCanvas.setAutoPanPolicy({connection:{enabled:false}})})()`);
  const handle=await evaluate(`(()=>{const r=document.querySelector('[data-handle-id=out]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:handle.x,y:handle.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:pane.edge,y:handle.y,button:'left',buttons:1});
  await new Promise(r=>setTimeout(r,100));assert.equal(await evaluate('window.autoPanCanvas.getViewport().x'),0);
  await evaluate("window.autoPanCanvas.setAutoPanPolicy({connection:{enabled:true,speed:5}})");
  await new Promise(r=>setTimeout(r,120));assert.ok(await evaluate('window.autoPanCanvas.getViewport().x')<0);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:pane.edge,y:handle.y,button:'left',buttons:0,clickCount:1});
  await evaluate(`(()=>{window.autoPanCanvas.setGraph({nodes:[{id:'a',label:'A',position:{x:100,y:100},width:120,height:80,selected:true,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]});window.autoPanCanvas.setViewport({x:0,y:0,zoom:1});window.autoPanCanvas.setAutoPanPolicy({node:{enabled:true,speed:15,acceleration:'vue-flow'}});window.firstPan=undefined;window.stopOnPan=window.autoPanCanvas.on('viewportChange',v=>{if(window.firstPan===undefined){window.firstPan=v.x;window.autoPanCanvas.setAutoPanPolicy({node:{enabled:false}})}})})()`);
  const near=await evaluate(`(()=>{const n=document.querySelector('[data-node-id=a]').getBoundingClientRect(),r=document.querySelector('.graphkit-canvas').getBoundingClientRect();return {x:n.x+n.width/2,y:n.y+n.height/2,edge:r.right-39}})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:near.x,y:near.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:near.edge,y:near.y,button:'left',buttons:1});
  await new Promise(r=>setTimeout(r,120));assert.equal(await evaluate('window.firstPan'),-.375);await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:near.edge,y:near.y,button:'left',buttons:0,clickCount:1});await evaluate('window.stopOnPan()');
  await evaluate(`(()=>{window.autoPanCanvas.setGraph({nodes:[{id:'a',label:'A',position:{x:100,y:100},width:120,height:80,selected:true,handles:[{id:'out',kind:'source',side:'right'}]}],edges:[]});window.autoPanCanvas.setViewport({x:0,y:0,zoom:1});window.autoPanCanvas.setAutoPanPolicy({connection:{enabled:true,speed:15,acceleration:'vue-flow'}});window.firstPan=undefined;window.stopOnPan=window.autoPanCanvas.on('viewportChange',v=>{if(window.firstPan===undefined){window.firstPan=v.x;window.autoPanCanvas.setAutoPanPolicy({connection:{enabled:false}})}})})()`);
  const source=await evaluate(`(()=>{const h=document.querySelector('[data-handle-id=out]').getBoundingClientRect(),r=document.querySelector('.graphkit-canvas').getBoundingClientRect();return {x:h.x+h.width/2,y:h.y+h.height/2,edge:r.right-39}})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:source.x,y:source.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:source.edge,y:source.y,button:'left',buttons:1});
  await new Promise(r=>setTimeout(r,120));assert.equal(await evaluate('window.firstPan'),-.375);await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:source.edge,y:source.y,button:'left',buttons:0,clickCount:1});await evaluate('window.stopOnPan()');
  console.log('Chromium runtime node, selection and connection auto-pan and source velocity passed.');
} finally { socket?.close(); chrome?.kill(); if(chrome&&chrome.exitCode===null)await new Promise(r=>chrome.once('exit',r));if(server)await new Promise(r=>server.close(r));await rm(userDataDir,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }
