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
  const bundle = await build({ entryPoints: [resolve('examples/playground/test/history-keyboard-delete.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent', target:'esnext' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const readyDeadline=Date.now()+10000;while(!await evaluate("Boolean(window.fixture)")){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}const wait = async (expression) => {const deadline = Date.now()+10000;while(Date.now()<deadline){const value=await evaluate(expression);if(value)return value;await new Promise(resolve=>setTimeout(resolve,25));}throw Error(`Timed out: ${expression}`);};
  await evaluate('window.fixture.insert();window.fixture.focusCanvas()');assert.equal(await evaluate('window.fixture.hasAdded()'),true);
  const key = async (shift) => {const modifiers=2+(shift?8:0);await call('Input.dispatchKeyEvent',{type:'keyDown',key:shift?'Z':'z',code:'KeyZ',modifiers,windowsVirtualKeyCode:90});await call('Input.dispatchKeyEvent',{type:'keyUp',key:shift?'Z':'z',code:'KeyZ',modifiers,windowsVirtualKeyCode:90});};
  await key(false);assert.equal(await evaluate('window.fixture.hasAdded()'),false);assert.match((await evaluate('window.fixture.read()')).status,/Undo: committed/);
  await key(true);assert.equal(await evaluate('window.fixture.hasAdded()'),true);assert.match((await evaluate('window.fixture.read()')).status,/Redo: committed/);
  await key(false);assert.equal(await evaluate('window.fixture.hasAdded()'),false);
  await evaluate('window.fixture.focusHostButton()');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'y',code:'KeyY',modifiers:2,windowsVirtualKeyCode:89});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'y',code:'KeyY',modifiers:2,windowsVirtualKeyCode:89});assert.equal(await evaluate('window.fixture.hasAdded()'),false);
  await evaluate('window.fixture.focusCanvas()');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'y',code:'KeyY',modifiers:2,windowsVirtualKeyCode:89});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'y',code:'KeyY',modifiers:2,windowsVirtualKeyCode:89});assert.equal(await evaluate('window.fixture.hasAdded()'),true);assert.match((await evaluate('window.fixture.read()')).status,/Redo: committed/);
  console.log('Trusted Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y undo and redo canvas edits.');await evaluate('window.fixture.destroy()');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
