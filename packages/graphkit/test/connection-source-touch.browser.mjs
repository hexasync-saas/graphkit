import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'edge-hit-default-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/connection-source-touch.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent', nodePaths: [resolve('node_modules')] });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const sourceCss = '';
  const html = `<!doctype html><html><head><style>${tokens}${sourceCss}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${encodeURIComponent(process.env.MODE ?? 'valid')}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await call('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2}); await call('Page.enable'); await call('Page.reload');
  await wait("Boolean(window.fixture && document.querySelectorAll('[data-handle-kind]').length>=2)");
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const {a,b}=await evaluate('window.fixture.points()'); const mode=process.env.MODE ?? 'valid';
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...a,id:1}]});
  if (mode === 'escape') {
    await evaluate("document.querySelector('.graphkit-canvas').focus()");
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await new Promise(r=>setTimeout(r,100));
    const other=await evaluate("(()=>{const r=document.querySelector('#other-action').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
    await call('Input.dispatchMouseEvent',{type:'mousePressed',...other,button:'left',buttons:1,clickCount:1}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',...other,button:'left',buttons:0,clickCount:1});
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await new Promise(r=>setTimeout(r,30));
    const value=await evaluate('window.fixture.read()'); assert.equal(value.state,null); assert.equal(value.otherClicks,1);
    assert.deepEqual(value.events.map(e=>e.type),['connectStart','connectEnd']); assert.equal(value.events[1].outcome,'cancelled');
  } else if (mode === 'host-stop-tap') {
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await new Promise(r=>setTimeout(r,30));
    const value=await evaluate('window.fixture.read()'); assert.equal(value.state,null); assert.equal(value.edges,0); assert.equal(value.hostTouchEnds,1); assert.deepEqual(value.events,[]);
  } else if (mode === 'reentry') {
    await new Promise(r=>setTimeout(r,100)); await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const value=await evaluate('window.fixture.read()'); assert.equal(value.state,'click');
    assert.deepEqual(value.events.map(e=>e.type),['connectStart','connectEnd','clickConnectStart']); assert.equal(value.events[0].native,'touchstart');
  } else if (mode === 'tap') {
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await new Promise(r=>setTimeout(r,30));
    assert.equal((await evaluate('window.fixture.read()')).state,'click');
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...b,id:3}]}); await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal((await evaluate('window.fixture.read()')).edges,1);
  } else {
    await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...b,id:1}]});
    if (mode === 'stale') await evaluate('window.fixture.disableTarget()');
    if (mode === 'moved') await evaluate('window.fixture.moveTarget()');
    const pane={x:700,y:450}; await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...b,id:1},{...pane,id:2}]});
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{...pane,id:2}]}); const first=await evaluate('window.fixture.read()');
    assert.equal(first.edges,0); assert.equal(first.state,'pointer');
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); const last=await evaluate('window.fixture.read()');
    assert.equal(last.edges,mode === 'valid' ? 1 : 0);
    assert.equal(last.events.at(-1).type,'connectEnd');
    assert.equal(last.events.at(-1).outcome,mode === 'valid' ? 'committed' : 'cancelled');
    if (mode === 'valid') { assert.equal(last.events[0].native,'touchstart'); assert.equal(last.events[1].native,'touchmove'); assert.equal(last.events.at(-1).native,'touchend'); }
    if (mode === 'host-stop') assert.equal(last.hostTouchEnds,2);
  }
  console.log(`Source touch ${mode} passed.`);


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
