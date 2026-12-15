import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-zoom-tab-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/zoom-menu-tab.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const readyDeadline = Date.now() + 10000;
  while (!await evaluate('Boolean(window.zoomTabTest)')) { if (Date.now() > readyDeadline) throw Error('Fixture did not initialize'); await new Promise(resolve => setTimeout(resolve, 30)); }
  await call("Emulation.setDeviceMetricsOverride",{width:320,height:120,deviceScaleFactor:1,mobile:false});
  await evaluate("document.querySelector('#host').style.height='0px'");
  await evaluate("window.zoomTabTest.open('open')");
  await call('Input.dispatchKeyEvent', {type:'keyDown',key:'End',code:'End',windowsVirtualKeyCode:35});
  const read=()=>evaluate(`(()=>{const s=document.querySelectorAll('body > div')[1].shadowRoot,m=s.querySelector('[role=menu]'),a=s.activeElement,r=a.getBoundingClientRect(),p=m.getBoundingClientRect();return {active:a.textContent,scroll:m.scrollTop,visible:r.bottom<=p.bottom&&r.top>=p.top,menuHeight:p.height,scrollHeight:m.scrollHeight,pageY:window.scrollY}})()`);
  let state=await read();assert.equal(state.active,'Fit view');assert.ok(state.scroll>0);assert.equal(state.visible,true);assert.equal(state.pageY,0);assert.ok(state.scrollHeight>state.menuHeight);const bottomScroll=state.scroll;
  await evaluate("document.querySelectorAll('body > div')[1].shadowRoot.querySelector('[role=menu]').scrollTop=0");
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  state=await read();assert.equal(state.scroll,0);assert.equal(state.pageY,0);
  await call('Emulation.setDeviceMetricsOverride',{width:320,height:100,deviceScaleFactor:1,mobile:false});
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  state=await read();assert.equal(state.active,'Fit view');assert.equal(state.visible,true);assert.equal(state.pageY,0);
  await call('Input.dispatchKeyEvent', {type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35});
  await call('Input.dispatchKeyEvent', {type:'keyDown',key:'Home',code:'Home',windowsVirtualKeyCode:36});
  state=await read();assert.equal(state.active,'50 %');assert.ok(state.scroll<bottomScroll);assert.equal(state.visible,true);assert.equal(state.pageY,0);
  await evaluate(`window.zoomEscapeEvents=[];document.addEventListener('keydown', event => { if (event.key === 'Escape') window.zoomEscapeEvents.push({ trusted: event.isTrusted, prevented: event.defaultPrevented }); });`);
  for (const modifiers of [1, 2, 4, 8]) {
    await call('Input.dispatchKeyEvent', {type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,modifiers});
    await call('Input.dispatchKeyEvent', {type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,modifiers});
    assert.equal((await evaluate("window.zoomTabTest.state('open')")).expanded, 'true');
  }
  assert.deepEqual(await evaluate('window.zoomEscapeEvents'), Array.from({length:4}, () => ({trusted:true, prevented:false})));
  console.log('Zoom menu keeps keyboard focus visible and leaves modified Escape to the host.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
