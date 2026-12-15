import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const userDataDir = await mkdtemp(join(tmpdir(), 'history-keyboard-delete-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('examples/playground/demo/editor-actions.ts')], outfile: 'connections-history.js', bundle: true, write: false, format: 'iife', logLevel: 'silent', target:'esnext' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const page = await readFile(resolve('examples/playground/demo/editor-actions.html'), 'utf8');
  const html = page.replace('<link rel="stylesheet" href="/dist/editor-actions.css">', `<style>${tokens} #canvas{width:800px;height:500px}</style>`).replace('<script type="module" src="/dist/editor-actions.js"></script>', () => `<script>window.onerror=(message)=>document.body.dataset.error=String(message);</script><script>${bundle.outputFiles.find(file=>file.path.endsWith('.js')).text}</script>`);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const readyDeadline=Date.now()+10000;while(!await evaluate("Boolean(document.querySelector('[data-node-id=source]'))")){if(Date.now()>readyDeadline)throw Error('not ready: '+await evaluate('document.body.dataset.error'));await new Promise(r=>setTimeout(r,30));}
  const click = async selector => { const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1});};
  await call('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false});
  const points = await evaluate(`(()=>{let n=document.querySelector('#external-step').getBoundingClientRect(),edge=document.querySelector('[data-edge-hit=source-target]'),pt=edge.getPointAtLength(edge.getTotalLength()/2).matrixTransform(edge.getScreenCTM());return {from:{x:n.x+n.width/2,y:n.y+n.height/2},to:{x:pt.x,y:pt.y}}})()`);
  await evaluate(`window.testDrops=[];document.addEventListener('drop',e=>window.testDrops.push({trusted:e.isTrusted,edge:e.target.getAttribute('data-edge-hit')}),true)`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...points.from});await call('Input.dispatchMouseEvent',{type:'mousePressed',...points.from,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=12;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:points.from.x+(points.to.x-points.from.x)*i/12,y:points.from.y+(points.to.y-points.from.y)*i/12,button:'left',buttons:1});
  await new Promise(r=>setTimeout(r,60));await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:points.to.x+1,y:points.to.y,button:'left',buttons:1});await new Promise(r=>setTimeout(r,60));
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',...points.to,button:'left',buttons:0,clickCount:1});
  await new Promise(r=>setTimeout(r,100));const state=await evaluate("({nodes:document.querySelectorAll('[data-node-id]').length,edges:document.querySelectorAll('[data-edge-id]').length,status:document.querySelector('#status').textContent})");console.log('trusted drag result',state);assert.equal(state.nodes,3);assert.equal(state.edges,2);assert.deepEqual(await evaluate('window.testDrops'),[{trusted:true,edge:'source-target'}]);
  await click('#undo');
  const fakePoint = await evaluate(`(()=>{const edge=document.querySelector('[data-edge-hit=source-target]'),p=edge.getPointAtLength(edge.getTotalLength()/2),fake=document.createElement('span');fake.dataset.edgeHit='source-target';fake.id='fake-edge';fake.style.cssText='position:absolute;width:30px;height:30px;z-index:9999;left:'+(p.x-15)+'px;top:'+(p.y-15)+'px';document.querySelector('[data-workflow-scene]').append(fake);const r=fake.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  assert.equal(await evaluate(`document.elementFromPoint(${fakePoint.x},${fakePoint.y})?.id`),'fake-edge');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...points.from});await call('Input.dispatchMouseEvent',{type:'mousePressed',...points.from,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=12;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:points.from.x+(fakePoint.x-points.from.x)*i/12,y:points.from.y+(fakePoint.y-points.from.y)*i/12,button:'left',buttons:1});
  await new Promise(r=>setTimeout(r,60));await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:fakePoint.x+1,y:fakePoint.y,button:'left',buttons:1});await new Promise(r=>setTimeout(r,60));await call('Input.dispatchMouseEvent',{type:'mouseReleased',...fakePoint,button:'left',buttons:0,clickCount:1});
  await new Promise(r=>setTimeout(r,100));const fakeState=await evaluate("({nodes:document.querySelectorAll('[data-node-id]').length,edges:document.querySelectorAll('[data-edge-id]').length,status:document.querySelector('#status').textContent})");assert.equal(fakeState.nodes,3);assert.equal(fakeState.edges,1);assert.match(fakeState.status,/added/);assert.deepEqual(await evaluate('window.testDrops'),[{trusted:true,edge:'source-target'},{trusted:true,edge:'source-target'}]);


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
