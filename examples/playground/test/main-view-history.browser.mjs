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
  const bundle = await build({ entryPoints: [resolve('examples/playground/demo/main.ts')], outfile: 'connections-history.js', bundle: true, write: false, format: 'iife', logLevel: 'silent', target:'esnext', plugins:[{name:'expose-test-canvas',setup(build){build.onLoad({filter:/\/demo\/main\.ts$/},async args=>({contents:(await readFile(args.path,'utf8'))+'\nObject.assign(window,{testCanvas:()=>canvas});',loader:'ts'}));}}] });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const page = await readFile(resolve('examples/playground/demo/index.html'), 'utf8');
  const html = page.replace('<link rel="stylesheet" href="/dist/main.css">', `<style>${tokens} #canvas{width:800px;height:500px}</style>`).replace('<script type="module" src="/dist/main.js"></script>', () => `<script>window.onerror=(message)=>document.body.dataset.error=String(message);</script><script>${bundle.outputFiles.find(file=>file.path.endsWith('.js')).text}</script>`);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const readyDeadline=Date.now()+10000;while(!await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))")){if(Date.now()>readyDeadline)throw Error('not ready: '+await evaluate('document.body.dataset.error'));await new Promise(r=>setTimeout(r,30));}
  const click = async selector => { const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1});};
  await call('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false});
  const drag = async (dx) => { const p=await evaluate(`(()=>{const r=document.querySelector('[data-node-id=fetch]').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+dx,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+dx,y:p.y,button:'left',buttons:0,clickCount:1});};
  const position=()=>evaluate(`window.testCanvas().getSnapshot().nodes.find(n=>n.id==='fetch').position`);
  await drag(40); const saved=await position();await click('#save');await evaluate('new Promise(r=>setTimeout(r,100))');await drag(50);const before=await position();await click('#update-graph');await click('#restore');await evaluate('new Promise(r=>setTimeout(r,100))');const restored=await position();await click('#undo-group');const undone=await position();assert.deepEqual(restored,saved);assert.deepEqual(undone,before);await click('#undo-group');assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='review')"),false);await click('#redo-group');await click('#redo-group');assert.deepEqual(await position(),saved);
  await click('#restore'); await evaluate('new Promise(r=>setTimeout(r,100))');
  await click('#undo-group'); assert.deepEqual(await position(),before, 'no-op restore does not add a history entry');
  await click('#redo-group'); assert.deepEqual(await position(),saved);
  await click('#reset'); await evaluate('new Promise(r=>setTimeout(r,100))'); const reset=await position(); assert.notDeepEqual(reset,saved);
  const resetViewport=await evaluate('window.testCanvas().getViewport()'); await click('#undo-group'); assert.deepEqual(await position(),saved); assert.deepEqual(await evaluate('window.testCanvas().getViewport()'),resetViewport,'undo changes positions only');
  await click('#redo-group'); assert.deepEqual(await position(),reset);
  await evaluate(`window.removeOriginal=Storage.prototype.removeItem;Storage.prototype.removeItem=function(){throw Error('storage unavailable')}`);
  await click('#reset'); await evaluate('new Promise(r=>setTimeout(r,100))'); assert.match(await evaluate("document.querySelector('#status').textContent"),/storage unavailable/); assert.deepEqual(await position(),reset);
  await evaluate('Storage.prototype.removeItem=window.removeOriginal');
  await evaluate(`window.getOriginal=Storage.prototype.getItem;Storage.prototype.getItem=function(){throw Error('load unavailable')}`);
  await click('#restore'); await evaluate('new Promise(r=>setTimeout(r,100))'); assert.match(await evaluate("document.querySelector('#status').textContent"),/load unavailable/); assert.deepEqual(await position(),reset);
  await evaluate('Storage.prototype.getItem=window.getOriginal'); await click('#undo-group'); assert.deepEqual(await position(),saved);
  console.log('View position restore/reset preserve history and storage errors.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
