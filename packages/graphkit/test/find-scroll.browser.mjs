import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-pseudo-image-')); let server, chrome, socket;
try {
  const bundle = await build({entryPoints: [resolve('packages/graphkit/test/find-scroll.browser.fixture.ts')],bundle:true,write:false,format:'iife',logLevel:'silent'});
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html data-mode="${process.env.MODE ?? 'success'}"><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png' || req.url === '/replacement.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'" }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  await call('Emulation.setDeviceMetricsOverride',{width:600,height:240,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('[data-workflow-find] input').focus()");
  await evaluate("window.scrollTo(0,0)");
  for (let i=0;i<12;i++) { await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40}); }
  const state=await evaluate("(()=>({windowY:window.scrollY,hostScroll:document.querySelector('#host').scrollTop,listScroll:document.querySelector('[data-workflow-find] [role=listbox]').scrollTop,focus:document.activeElement?.matches('[data-workflow-find] input')}))()");
  assert.equal(state.windowY,0); assert.equal(state.hostScroll,0); assert.ok(state.listScroll>0); assert.equal(state.focus,true);
  const point = await evaluate("(()=>{const r=document.querySelector('[data-workflow-find] [role=listbox]').getBoundingClientRect();return {x:r.left+20,y:Math.min(200,r.top+40)}})()");
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:-120});
  await new Promise(resolve => setTimeout(resolve, 150));
  const afterWheel = await evaluate("document.querySelector('[data-workflow-find] [role=listbox]').scrollTop");
  assert.ok(afterWheel < state.listScroll); assert.equal(await evaluate('window.scrollY'),0);
  await call('Input.insertText',{text:'Node'});
  const visible=()=>evaluate("(()=>{const list=document.querySelector('[data-workflow-find] [role=listbox]'),row=list.querySelector('[aria-selected=true]');const a=row.getBoundingClientRect(),b=list.getBoundingClientRect();return a.top>=b.top-1&&a.bottom<=b.bottom+1})()");
  assert.equal(await visible(),true); assert.equal(await evaluate('window.scrollY'),0);
  for(let i=0;i<12;i++){await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});}
  await evaluate("document.querySelector('[data-workflow-find] [role=listbox]').scrollTop=0");
  await evaluate("(()=>{const row=document.querySelector('[data-workflow-find] [aria-selected=true]');window.findScrollCanvas.graphState.removeNode('n'+row.textContent.trim().slice(5))})()");
  assert.equal(await visible(),true); assert.equal(await evaluate('window.scrollY'),0);
  console.log('Find keyboard scrolling stays within the result list.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
