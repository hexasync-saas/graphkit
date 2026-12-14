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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/node-locked-pan.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${process.env.NESTED_SHADOW ? '#nested' : process.env.CLOSED_SHADOW ? '#closed' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const readyDeadline=Date.now()+10000;while(!await evaluate("Boolean(window.fixture)")){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}for (const scenario of [
    {distance:0, modifiers:0, expectedX:0, events:['click']},
    {distance:50, modifiers:0, expectedX:50, events:[]},
    {distance:50, modifiers:2, expectedX:0, events:['click']},
  ]) {
    await evaluate('window.fixture.reset()'); const p=await evaluate('window.fixture.point()');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:scenario.modifiers});
    if(scenario.distance) await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+scenario.distance,y:p.y,button:'left',buttons:1,modifiers:scenario.modifiers});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+scenario.distance,y:p.y,button:'left',buttons:0,clickCount:1,modifiers:scenario.modifiers});
    const sample=await evaluate('window.fixture.sample()'); assert.equal(sample.viewport.x,scenario.expectedX);assert.deepEqual(sample.events,scenario.events);assert.deepEqual(sample.changes,scenario.expectedX ? [scenario.expectedX] : []);
  }
  await evaluate('window.fixture.reset()'); const detached=await evaluate('window.fixture.point()');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:detached.x,y:detached.y,button:'left',buttons:1,clickCount:1});
  await evaluate('window.fixture.detachNode()');
  const detachDistance=process.env.DETACH_INSIDE ? 50 : 700;
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:detached.x+detachDistance,y:detached.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:detached.x+detachDistance,y:detached.y,button:'left',buttons:0,clickCount:1});
  const detachedResult=await evaluate('window.fixture.sample()');assert.equal(detachedResult.viewport.x,detachDistance);assert.deepEqual(detachedResult.notifications,[detachDistance]);
  await evaluate('window.fixture.destroy()');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
