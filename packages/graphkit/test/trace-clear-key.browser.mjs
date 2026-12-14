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
  const bundle = await build({entryPoints: ['packages/graphkit/test/trace-clear-key.browser.fixture.ts'], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${process.env.MODE??'managed'}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const readyDeadline=Date.now()+10000;while(!await evaluate("Boolean(window.fixture)")){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}const mode=process.env.MODE??'managed';
  if(mode==='default') {
    assert.equal((await evaluate('window.fixture.sample()')).trace,true);
    assert.equal(await evaluate("document.querySelector('[data-trace-direction=both]')?.getAttribute('aria-pressed')"),'true');
    assert.deepEqual(await evaluate('window.fixture.traceDefaults()'),{out:'true',all:true});
  } else if(mode.startsWith('pane')) {
    const target=await evaluate("document.elementFromPoint(700,450)?.hasAttribute('data-workflow-scene')"); assert.equal(target,true);
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:700,y:450});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:700,y:450,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:700,y:450,button:'left',buttons:0,clickCount:1});
    const after=await evaluate('window.fixture.sample()'); assert.equal(after.trace,mode==='pane-prevent'); assert.deepEqual(after.nodes,['a']); assert.deepEqual(after.edges,['e']);
  } else {
    await evaluate('window.fixture.focus()'); await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});const after=await evaluate('window.fixture.sample()');assert.equal(after.trace,mode==='prevent');assert.deepEqual(after.nodes,mode==='managed'?[]:['a']);assert.deepEqual(after.edges,mode==='managed'?[]:['e']);
  }
  console.log('Trace clear '+mode+' passed.');await evaluate('window.fixture.destroy()');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
