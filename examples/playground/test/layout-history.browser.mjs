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
  const bundle = await build({ entryPoints: [resolve('examples/playground/demo/layout.ts')], outfile: 'connections-history.js', bundle: true, write: false, format: 'iife', logLevel: 'silent', target:'esnext' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const page = await readFile(resolve('examples/playground/demo/layout.html'), 'utf8');
  const html = page.replace('<link rel="stylesheet" href="/dist/layout.css">', `<style>${tokens} #canvas{width:800px;height:500px}</style>`).replace('<script type="module" src="/dist/layout.js"></script>', () => `<script>window.onerror=(message)=>document.body.dataset.error=String(message);</script><script>${bundle.outputFiles.find(file=>file.path.endsWith('.js')).text}</script>`);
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
  const wait=async expression=>{const deadline=Date.now()+10000;while(Date.now()<deadline){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,20));}throw Error(`timeout: ${expression}`)};
  const pos=()=>evaluate("document.querySelector('[data-node-id=fetch]').style.left+','+document.querySelector('[data-node-id=fetch]').style.top");
  const before=await pos();await click('#run');await wait("document.querySelector('#status').textContent.includes('Layout committed')");const after=await pos();assert.notEqual(before,after);
  await click('#undo'); assert.equal(await pos(),before); await click('#redo'); assert.equal(await pos(),after);
  await click('#reset'); assert.equal(await pos(),before); await click('#undo'); assert.equal(await pos(),after);
  await evaluate("document.querySelector('#decision').value='reject'"); await click('#undo');assert.equal(await pos(),after);
  await evaluate("document.querySelector('#decision').value='defer'"); await click('#undo');assert.equal(await pos(),after);
  await evaluate("document.querySelector('#decision').value='accept';document.querySelector('[data-node-id=fetch]').focus()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',windowsVirtualKeyCode:90,modifiers:2});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'z',code:'KeyZ',windowsVirtualKeyCode:90,modifiers:2});assert.equal(await pos(),before);
  await click('#redo'); assert.equal(await pos(),after);
  for (const value of ['reject','defer']) { await evaluate(`document.querySelector('#decision').value=${JSON.stringify(value)}`); await click('#reset'); assert.equal(await pos(),after); }
  await evaluate("document.querySelector('#decision').value='accept'; const input=document.createElement('input');input.id='host-input';input.value='test';document.querySelector('#canvas').append(input);input.focus()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',windowsVirtualKeyCode:90,modifiers:2});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'z',code:'KeyZ',windowsVirtualKeyCode:90,modifiers:2}); assert.equal(await pos(),after);
  await click('#reset'); assert.equal(await pos(),before); await click('#reset'); await click('#undo'); assert.equal(await pos(),after);
  await evaluate("document.querySelector('#animate').checked=true"); await click('#run'); await click('#undo'); await new Promise(resolve=>setTimeout(resolve,400)); assert.equal(await pos(),before);
  console.log('Layout and reset support decision-aware undo/redo.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
