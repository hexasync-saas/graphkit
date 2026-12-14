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
    import { createWorkflowCanvas, createWorkflowRendererRegistry } from '../../packages/graphkit/src/index.ts';
    const registry=createWorkflowRendererRegistry(error=>{throw error.error});window.registry=registry;window.log=[];document.querySelector('#canvas').addEventListener('pointerdown',()=>window.log.push('pointerdown'));
    registry.register('node','custom',container=>{const wrap=document.createElement('div');wrap.className='grab';wrap.innerHTML='<button class="button">Button</button><input class="input" value="text"><button class="nodrag">No drag</button>';wrap.querySelector('.button').addEventListener('click',()=>window.log.push('click'));container.append(wrap);return{update(){},dispose(){wrap.remove()}};});
    window.dragCanvas=createWorkflowCanvas(document.querySelector('#canvas'),{nodes:[{id:'a',type:'custom',label:'A',position:{x:100,y:100},width:240,height:100,dragHandle:'.grab'}],edges:[]},{renderers:registry,gesture:{interactiveDragHandle:'vue-flow'},nodeAutoPan:{enabled:false}});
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
  let ready=false;while(!ready && Date.now()<timeout){try{ready=await evaluate("!!document.querySelector('[data-node-id=a] .button')")}catch{}if(!ready)await new Promise(r=>setTimeout(r,50));}assert.ok(ready);
  const point=selector=>evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const event=(type,p,x=p.x)=>call('Input.dispatchMouseEvent',{type,x,y:p.y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  let p=await point('.button');await event('mousePressed',p);await event('mouseReleased',p);
  assert.equal(await evaluate("document.activeElement?.className"),'button');assert.ok(await evaluate('window.log.includes("pointerdown")'));assert.equal(await evaluate('window.log.filter(x=>x==="click").length'),1);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.equal(await evaluate('window.log.filter(x=>x==="click").length'),2);
  p=await point('.input');await event('mousePressed',p);await event('mouseReleased',p);await call('Input.insertText',{text:'x'});assert.ok((await evaluate("document.querySelector('.input').value")).includes('x'));
  p=await point('.button');const before=await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x');await event('mousePressed',p);await event('mouseMoved',p,p.x+30);await event('mouseMoved',p,p.x+60);await event('mouseReleased',p,p.x+60);
  assert.equal(await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x'),before+60);assert.equal(await evaluate('window.log.filter(x=>x==="click").length'),2);
  p=await point('.input');const beforeInput=await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x');await event('mousePressed',p);await event('mouseMoved',p,p.x+30);await event('mouseMoved',p,p.x+50);await event('mouseReleased',p,p.x+50);assert.equal(await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x'),beforeInput+50);
  p=await point('.nodrag');const beforeNo=await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x');await event('mousePressed',p);await event('mouseMoved',p,p.x+40);await event('mouseReleased',p,p.x+40);assert.equal(await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x'),beforeNo);
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  p=await point('.button');const beforeTouch=await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+30,y:p.y,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+60,y:p.y,id:1}]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x'),beforeTouch+60);
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});await call('Emulation.setDeviceMetricsOverride',{width:1400,height:800,deviceScaleFactor:1,mobile:false});
  p=await point('.button');const outside=await evaluate("document.querySelector('.graphkit-canvas').getBoundingClientRect().right+20");const beforeOutside=await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x');
  await event('mousePressed',p);await event('mouseMoved',p,outside);await event('mouseReleased',p,outside);
  assert.equal(await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x'),beforeOutside+outside-p.x);
  await evaluate(`(()=>{window.shadowButtons={};for(const mode of ['open','closed'])window.registry.register('node','shadow-'+mode,container=>{const element=document.createElement('div');element.className='grab';const tree=element.attachShadow({mode});const button=document.createElement('button');button.textContent=mode;button.addEventListener('click',()=>window.log.push(mode+'-click'));tree.append(button);container.append(element);window.shadowButtons[mode]=button;return{update(){},dispose(){element.remove()}}})})()`);
  for(const mode of ['open','closed']){
    await evaluate(`window.dragCanvas.setGraph({nodes:[{id:'a',type:'shadow-${mode}',label:'A',position:{x:100,y:100},width:240,height:100,dragHandle:'.grab'}],edges:[]})`);
    const shadow=await evaluate(`(()=>{const r=window.shadowButtons['${mode}'].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await event('mousePressed',shadow);await event('mouseReleased',shadow);assert.ok(await evaluate(`window.log.includes('${mode}-click')`));
    await event('mousePressed',shadow);await event('mouseMoved',shadow,shadow.x+40);await event('mouseReleased',shadow,shadow.x+40);assert.equal(await evaluate('window.dragCanvas.getSnapshot().nodes[0].position.x'),140);
  }
  console.log('Chromium interactive drag click/focus/input/no-drag, shadow, outside-root and emulated touch passed.');
} finally { socket?.close(); chrome?.kill(); if(chrome&&chrome.exitCode===null)await new Promise(r=>chrome.once('exit',r));if(server)await new Promise(r=>server.close(r));await rm(userDataDir,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }
