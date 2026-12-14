import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-control-shadow-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/jump-overlay.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2 = Date.now()+10000;
  while (!await evaluate('Boolean(window.fixture)')) { if(Date.now()>deadline2) throw Error('not ready'); await new Promise(r=>setTimeout(r,30)); }
  while(!await evaluate("Boolean(document.querySelector('[data-jump-overflow]'))")){if(Date.now()>deadline2)throw Error('jump controls not ready');await new Promise(r=>setTimeout(r,30));}
  while(!await evaluate("Boolean(document.querySelector('[data-jump-overflow]'))")){if(Date.now()>deadline2)throw Error('jump controls not ready');await new Promise(r=>setTimeout(r,30));}
  const read=()=>evaluate('window.fixture.read()'); const before=await read(); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:before.button.x,y:before.button.y,button:'left',clickCount:1}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:before.button.x,y:before.button.y,button:'left',clickCount:1});
  const opened=await read(); assert.equal(opened.button.expanded,'true');assert.equal(opened.button.focus,true);assert.equal(opened.list.position,'absolute');assert.equal(opened.list.overflow,'auto');assert.ok(Math.abs(opened.group.width-before.group.width)<1);assert.equal(opened.list.count,27);assert.ok(opened.list.scrollHeight>opened.list.clientHeight);
  await evaluate(`window.jumpHostEvents=[];window.jumpCancel=e=>{if(e.key==='Escape'){e.preventDefault();window.jumpHostEvents.push('capture:'+e.isTrusted+':'+e.defaultPrevented)}};window.jumpBubble=e=>{if(e.key==='Escape')window.jumpHostEvents.push('bubble:'+e.isTrusted+':'+e.defaultPrevented)};document.addEventListener('keydown',window.jumpCancel,true);document.addEventListener('keydown',window.jumpBubble)`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
  assert.equal((await read()).list.hidden,false); assert.equal((await read()).button.focus,true); assert.deepEqual(await evaluate('window.jumpHostEvents'),['capture:true:true','bubble:true:true']);
  await evaluate(`document.removeEventListener('keydown',window.jumpCancel,true);document.removeEventListener('keydown',window.jumpBubble)`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27,modifiers:8}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27,modifiers:8}); assert.equal((await read()).list.hidden,false);
  await evaluate('window.fixture.move(450,480,1)');const edge=await read();assert.ok(edge.list.bottom<=edge.root.bottom);assert.ok(edge.list.top>=edge.root.top);assert.equal(edge.button.focus,true);
  await evaluate('window.fixture.move(300,300,2)');const zoom=await read();assert.ok(zoom.list.bottom<=zoom.root.bottom);assert.equal(zoom.list.count,27);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});const closed=await read();assert.equal(closed.list.hidden,true);assert.equal(closed.button.focus,true);
  await evaluate('window.fixture.rtl();window.fixture.move(100,100,1)');const rtlBefore=await read();await call('Input.dispatchMouseEvent',{type:'mousePressed',x:rtlBefore.button.x,y:rtlBefore.button.y,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:rtlBefore.button.x,y:rtlBefore.button.y,button:'left',clickCount:1});const rtl=await read();assert.equal(rtl.button.expanded,'true');assert.equal(rtl.button.focus,true);assert.equal(rtl.list.hit,true);assert.ok(rtl.list.left>=rtl.root.left);await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:rtl.list.left+10,y:rtl.list.top+10,deltaX:0,deltaY:80});await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');const scrolled=await read();assert.ok(scrolled.list.scrollTop>0);assert.deepEqual(scrolled.viewport,rtl.viewport);await evaluate('window.fixture.rotate();window.fixture.move(150,150,1)');const rotated=await read();assert.equal(rotated.button.expanded,'true');assert.equal(rotated.button.focus,true);assert.equal(rotated.list.count,27);
  await evaluate('window.fixture.move(-750,100,1)');
  const incoming = await evaluate(`(()=>{const button=document.querySelector('[data-jump-counter]');const r=button.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...incoming,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...incoming,button:'left',clickCount:1});
  assert.equal(await evaluate(`document.querySelector('[data-jump-counter]').getAttribute('aria-expanded')`),'true');
  await evaluate(`window.jumpHostEvents=[];document.addEventListener('keydown',window.jumpCancel,true);document.addEventListener('keydown',window.jumpBubble)`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
  assert.equal(await evaluate(`document.querySelector('[data-jump-counter]').getAttribute('aria-expanded')`),'true');assert.deepEqual(await evaluate('window.jumpHostEvents'),['capture:true:true','bubble:true:true']);
  await evaluate(`document.removeEventListener('keydown',window.jumpCancel,true);document.removeEventListener('keydown',window.jumpBubble)`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
  assert.equal(await evaluate(`document.querySelector('[data-jump-counter]').getAttribute('aria-expanded')`),'false');assert.equal(await evaluate(`document.activeElement===document.querySelector('[data-jump-counter]')`),true);
  await evaluate('window.fixture.destroy()');console.log('Jump overlay stays contained after pan/zoom and preserves trusted focus and Escape.');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
