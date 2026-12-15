import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-shortcuts-radius-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/node-secondary-touch.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${process.env.CONTROLLED?'?controlled':''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2 = Date.now()+10000;
  while (!await evaluate('Boolean(window.fixture)')) { if(Date.now()>deadline2) throw Error('not ready'); await new Promise(r=>setTimeout(r,30)); }
  await call('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false});await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});const p=await evaluate('window.fixture.read()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:950,y:700,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:950,y:700,id:1},{x:p.x,y:p.y,id:2}]});let state=await evaluate('window.fixture.read()');assert.deepEqual(state.selected,[]);assert.equal(state.proposals,0);assert.equal(state.seen,1);assert.equal(state.prevented,false);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:950,y:700,id:1}]});state=await evaluate('window.fixture.read()');assert.deepEqual(state.selected,[]);assert.equal(state.proposals,0);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y,id:3}]});state=await evaluate('window.fixture.read()');if(process.env.CONTROLLED)assert.ok(state.proposals>0);else assert.deepEqual(state.selected,['a']);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});const beforePinch=await evaluate('window.fixture.read()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:400,y:350,id:5}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:400,y:350,id:5},{x:500,y:350,id:6}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:400,y:350,id:5},{x:600,y:350,id:6}]});const afterPinch=await evaluate('window.fixture.read()');assert.notEqual(afterPinch.viewport.zoom,beforePinch.viewport.zoom);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');console.log('Secondary touch leaves node and host untouched; next primary touch works.');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
