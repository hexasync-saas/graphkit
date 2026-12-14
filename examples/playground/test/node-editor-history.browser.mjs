import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const userDataDir = await mkdtemp(join(tmpdir(), 'whiteboard-edge-')); let server, chrome, socket;
try {
  const root = resolve('examples/playground');
  // Everything is built in memory from source: the runner neither needs nor changes demo/dist.
  const bundle = await build({ entryPoints: [join(root, 'demo/node-editor.ts')], bundle: true, format: 'esm', outdir: join(root, 'demo/dist'), write: false, logLevel: 'silent', plugins: [{ name: 'graphkit-src', setup(b) { b.onResolve({ filter: /^@beehexa\/graphkit\/theme\.css$/ }, () => ({ path: join(root, '../../packages/graphkit/styles/theme.css') })); b.onResolve({ filter: /^@beehexa\/graphkit(\/whiteboard-geometry-worker)?$/ }, a => ({ path: join(root, '../../packages/graphkit/src', (a.path.slice('@beehexa/graphkit/'.length) || 'index') + '.ts') })); } }] });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents])); files.set('/node-editor.html', await readFile(join(root, 'demo/node-editor.html')));
  server = createServer((request, response) => { const content = files.get(request.url); const type = request.url.endsWith('.html') ? 'text/html; charset=utf-8' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript'; response.writeHead(content ? 200 : 404, { 'content-type': type }); response.end(content); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const { port } = server.address();
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${port}/node-editor.html`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('[data-custom-node-content]'))");
  const click = async selector => { const position=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...position});await call('Input.dispatchMouseEvent',{type:'mousePressed',...position,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...position,button:'left',buttons:0,clickCount:1}); };
  const text=()=>evaluate("document.querySelector('[data-custom-node-content]').textContent");
  await evaluate("document.querySelector('#node-message').value='New message'");await click('#update-data');
  assert.equal(await text(),'New message');await new Promise(resolve=>setTimeout(resolve,500));await click('#update-data');
  await evaluate("document.querySelector('#node-message').value='Rejected';document.querySelector('#decision').value='reject'");await click('#update-data');assert.equal(await text(),'New message');
  await evaluate("document.querySelector('#decision').value='defer'");await click('#update-data');assert.equal(await text(),'New message');
  await evaluate("document.querySelector('#decision').value='accept'");await click('#undo');assert.equal(await text(),'Review order');
  await click('#undo');assert.match(await evaluate("document.querySelector('#node-status').textContent"),/empty/);
  await click('#redo');assert.equal(await text(),'New message');
  console.log('Trusted node message accept/no-op/reject/defer/undo/redo passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
