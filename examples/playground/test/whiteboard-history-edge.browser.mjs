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
  // The page links /dist/main.css, which comes from demo/main.ts. Everything is built in memory from source: the runner neither needs nor changes demo/dist.
  const bundle = await build({ entryPoints: [join(root, 'demo/main.ts'), join(root, 'demo/whiteboard.ts'), join(root, 'demo/geometry-worker.ts')], bundle: true, format: 'esm', outdir: join(root, 'demo/dist'), write: false, logLevel: 'silent', plugins: [{ name: 'graphkit-src', setup(b) { b.onResolve({ filter: /^@beehexa\/graphkit\/theme\.css$/ }, () => ({ path: join(root, '../../packages/graphkit/styles/theme.css') })); b.onResolve({ filter: /^@beehexa\/graphkit(\/whiteboard-geometry-worker)?$/ }, a => ({ path: join(root, '../../packages/graphkit/src', (a.path.slice('@beehexa/graphkit/'.length) || 'index') + '.ts') })); } }] });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents])); files.set('/whiteboard.html', await readFile(join(root, 'demo/whiteboard.html')));
  server = createServer((request, response) => { const content = files.get(request.url); const type = request.url.endsWith('.html') ? 'text/html; charset=utf-8' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript'; response.writeHead(content ? 200 : 404, { 'content-type': type }); response.end(content); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const { port } = server.address();
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${port}/whiteboard.html`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('[data-edge-hit=first-next]'))");
  await evaluate("document.querySelector('#tool').value='rectangle';document.querySelector('#tool').dispatchEvent(new Event('change'))");
  const click = async selector => { await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',inline:'center'})`); const p=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1}); };
  await click('#apply-coordinates');await wait("document.querySelectorAll('[data-whiteboard-shape=rectangle]').length===1");
  await click('#edge-dashed');assert.equal(await evaluate("document.querySelector('#edge-dashed').checked"),true);
  await click('#undo');assert.equal(await evaluate("document.querySelector('#edge-dashed').checked"),false);assert.equal(await evaluate("document.querySelectorAll('[data-whiteboard-shape=rectangle]').length"),1);
  await click('#undo');assert.equal(await evaluate("document.querySelectorAll('[data-whiteboard-shape=rectangle]').length"),0);
  await click('#redo');await click('#redo');assert.equal(await evaluate("document.querySelector('#edge-dashed').checked"),true);assert.equal(await evaluate("document.querySelectorAll('[data-whiteboard-shape=rectangle]').length"),1);
  await evaluate("document.querySelector('#edge-type').value='bezier';document.querySelector('#edge-type').dispatchEvent(new Event('change',{bubbles:true}))");await click('#undo');assert.equal(await evaluate("document.querySelector('#edge-type').value"),'straight');await click('#redo');assert.equal(await evaluate("document.querySelector('#edge-type').value"),'bezier');
  console.log('Whiteboard edge settings preserve undo/redo and synchronize controls.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
