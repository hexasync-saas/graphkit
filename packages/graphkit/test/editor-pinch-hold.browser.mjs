import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: ['packages/graphkit/test/editor-pinch-hold.browser.fixture.ts'], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${process.env.MODE ? `?${process.env.MODE}` : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 300, id: 1 }] });
  if (process.env.MOVED === '1') await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 280, y: 300, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: process.env.MOVED === '1' ? 280 : 300, y: 300, id: 1 }, { x: 400, y: 300, id: 2 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 250, y: 300, id: 1 }, { x: 400, y: 300, id: 2 }] });
  console.log('during pinch',await evaluate('window.probe.state()'));await new Promise(resolve => setTimeout(resolve, 750)); console.log('after pause',await evaluate('window.probe.state()'));
  const after=await evaluate('window.probe.state()');assert.equal(after.menu,false);assert.ok(after.viewport.zoom > 1);assert.ok(!after.events.includes('cancel'));assert.deepEqual(after.errors,[]);await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:350,y:300,id:3}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await new Promise(resolve=>setTimeout(resolve,750));assert.equal((await evaluate('window.probe.state()')).menu,false);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:350,y:300,id:4}]});await new Promise(resolve=>setTimeout(resolve,750));const final=await evaluate('window.probe.state()');assert.equal(final.menu,true);assert.deepEqual(final.errors,[]);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.probe.destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
