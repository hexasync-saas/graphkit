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
  await evaluate("window.confirmCalls=0;window.confirmValue=false;window.confirm=()=>{window.confirmCalls++;return window.confirmValue}");
  const key=async(repeat=false)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete',windowsVirtualKeyCode:46,autoRepeat:repeat});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete',windowsVirtualKeyCode:46});await new Promise(r=>setTimeout(r,40));};
  const exists=()=>evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='fetch')");
  await click('[data-node-id=fetch]');await key(true);assert.equal(await evaluate('window.confirmCalls'),0);await key();assert.equal(await exists(),true);assert.equal(await evaluate('window.confirmCalls'),1);
  await evaluate('window.confirmValue=true');await key();assert.equal(await exists(),false);await click('#undo-group');assert.equal(await exists(),true);await click('#redo-group');assert.equal(await exists(),false);await click('#undo-group');
  await evaluate("const input=document.createElement('input');input.id='host-input';input.value='ab';document.querySelector('.graphkit-canvas').append(input);input.focus();input.setSelectionRange(0,1)");await key();assert.equal(await evaluate("document.querySelector('#host-input').value"),'b');assert.equal(await exists(),true);
  await evaluate("window.testCanvas().graphState.updateNode('fetch',{selected:false});window.testCanvas().graphState.updateNode('save',{selected:true});window.testCanvas().graphState.updateEdge('fetch-transform',{selected:true});document.querySelector('.graphkit-canvas').focus()");
  await key();assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='save')"),false);assert.equal(await evaluate("!!window.testCanvas().getSnapshot().edges.find(e=>e.id==='fetch-transform')"),false);
  await click('#undo-group');assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='save')"),true);assert.equal(await evaluate("!!window.testCanvas().getSnapshot().edges.find(e=>e.id==='fetch-transform')"),true);
  await evaluate("(()=>{const state=window.testCanvas().graphState;const original=state.prepareDeletion;window.basePrepare=original;state.prepareDeletion=async selection=>{const prepared=await original(selection);await new Promise(resolve=>setTimeout(resolve,200));return prepared};document.querySelector('.graphkit-canvas').focus()})()");
  await key();await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await new Promise(resolve=>setTimeout(resolve,250));
  assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='save')"),true);
  await evaluate("(()=>{const state=window.testCanvas().graphState;window.prepareCalls=0;window.releases=[];state.updateNode('save',{selected:true});state.prepareDeletion=selection=>{window.prepareCalls++;const result=window.basePrepare(selection);return new Promise(resolve=>window.releases.push(()=>Promise.resolve(result).then(resolve)))};document.querySelector('.graphkit-canvas').focus()})()");
  await key();await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await evaluate("window.testCanvas().graphState.updateNode('save',{selected:true})");await key();assert.equal(await evaluate('window.prepareCalls'),2);
  await evaluate('window.releases[0]()');await new Promise(resolve=>setTimeout(resolve,40));await key();assert.equal(await evaluate('window.prepareCalls'),2);
  await evaluate('window.releases[1]()');await new Promise(resolve=>setTimeout(resolve,80));assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='save')"),false);
  await click('#undo-group');assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='save')"),true);
  await evaluate("window.testCanvas().graphState.updateNode('save',{selected:true});document.querySelector('.graphkit-canvas').focus()");await key();await click('#mount');await click('#mount');
  await evaluate("window.testCanvas().graphState.updateNode('save',{selected:true});document.querySelector('.graphkit-canvas').focus()");await key();assert.equal(await evaluate("!!window.testCanvas().getSnapshot().nodes.find(n=>n.id==='save')"),false);
  console.log('Main deletion confirms and supports undo/redo.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
