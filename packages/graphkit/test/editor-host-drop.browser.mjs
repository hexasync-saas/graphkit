import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-drop-hit-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/editor-host-drop.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const p=await evaluate('window.fixture.sample()'); const data={items:[{mimeType:'application/x-graphkit-node+json',data:JSON.stringify({version:1,type:'item'})},{mimeType:'text/plain',data:'dropped text'}],dragOperationsMask:1};
  await call('Input.dispatchDragEvent',{type:'dragEnter',...p,data});await call('Input.dispatchDragEvent',{type:'dragOver',...p,data});await call('Input.dispatchDragEvent',{type:'drop',...p,data});
  await evaluate('new Promise(r=>setTimeout(r,30))');assert.deepEqual(await evaluate('window.fixture.result()'),{hostDrops:1,workflowDrops:0,trusted:true,bubbles:1,nativeTrusted:false,value:''});
  const native=await evaluate('window.fixture.nativeSample()');await call('Input.dispatchDragEvent',{type:'dragEnter',...native,data});await call('Input.dispatchDragEvent',{type:'dragOver',...native,data});await call('Input.dispatchDragEvent',{type:'drop',...native,data});await evaluate('new Promise(r=>setTimeout(r,30))');assert.deepEqual(await evaluate('window.fixture.result()'),{hostDrops:1,workflowDrops:0,trusted:true,bubbles:2,nativeTrusted:true,value:'dropped text'});
  const pane={x:650,y:400};await call('Input.dispatchDragEvent',{type:'dragEnter',...pane,data});await call('Input.dispatchDragEvent',{type:'dragOver',...pane,data});await call('Input.dispatchDragEvent',{type:'drop',...pane,data});await evaluate('new Promise(r=>setTimeout(r,30))');assert.deepEqual(await evaluate('window.fixture.result()'),{hostDrops:1,workflowDrops:1,trusted:true,bubbles:3,nativeTrusted:true,value:'dropped text'});const node=await evaluate('window.fixture.nodeSample()');await call('Input.dispatchDragEvent',{type:'dragEnter',...node,data});await call('Input.dispatchDragEvent',{type:'dragOver',...node,data});await call('Input.dispatchDragEvent',{type:'drop',...node,data});await evaluate('new Promise(r=>setTimeout(r,30))');assert.deepEqual(await evaluate('window.fixture.result()'),{hostDrops:1,workflowDrops:2,trusted:true,bubbles:4,nativeTrusted:true,value:'dropped text'});console.log('Host and native controls retain drops; pane and node reach workflow.');
  await evaluate('window.fixture.destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
