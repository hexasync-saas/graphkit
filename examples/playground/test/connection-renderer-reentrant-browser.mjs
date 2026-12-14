import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable && !process.argv.includes('--serve')) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-connection-events-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/connection-renderer-reentrant-fixture.ts')], outfile: join(root, 'test/connection-renderer-reentrant-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/connection-renderer-reentrant-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/connection-renderer-reentrant-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Connection events demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Connection events fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.lineReentrant && document.querySelector('[data-node-id=a]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Connection events fixture did not finish loading.');
  const evaluateLater = expression => evaluate(`new Promise(resolve => setTimeout(() => resolve(${expression}), 30))`);
  const mouse = (type,p,buttons=0) => call('Input.dispatchMouseEvent',{type,...p,button:'left',buttons,clickCount:1});
  async function exercise(mode) {
    await evaluate(`window.lineReentrant.reset('${mode}')`);
    const p=await evaluate(`(()=>{const r=document.querySelector('[data-handle-kind=source]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await mouse('mousePressed',p,1); await mouse('mouseReleased',p);
    const x=await evaluate(`document.querySelector('.graphkit-canvas').getBoundingClientRect().left`);
    await mouse('mouseMoved',{x:x+150,y:100}); await mouse('mouseMoved',{x:x+200,y:100});
    return evaluateLater(`(()=>({x:document.querySelector('[data-line]')?.getAttribute('data-x'),expected:String(window.lineReentrant.canvas.screenToFlowPosition({x:300,y:100}).x),events:window.lineReentrant.events,errors:window.lineReentrant.errors,disposals:window.lineReentrant.disposals,active:!!window.lineReentrant.canvas.getConnectionState(),lines:[...document.querySelectorAll('[data-line]')].map(e=>e.getAttribute('data-line')),edges:window.lineReentrant.canvas.getSnapshot().edges.length}))()`);
  }
  const update=await exercise('update');assert.equal(update.x,update.expected);assert.equal(update.events.filter(e=>e.type==='connectionProgress').length,3);assert.equal(update.active,true);
  const failure=await exercise('failure');assert.equal(failure.active,false);assert.equal(failure.disposals,1);assert.deepEqual(failure.events.filter(e=>e.type==='clickConnectEnd').map(e=>e.outcome),['error']);assert.equal(failure.edges,0);assert.ok(failure.errors.some(e=>e.includes('deferred renderer failure')));
  const replacement=await exercise('replacement');assert.equal(replacement.active,true);assert.deepEqual(replacement.lines,['2']);assert.equal(replacement.disposals,1);assert.ok(replacement.errors.some(e=>e.includes('deferred renderer failure')));
  await exercise('path-update');
  const path = await evaluate(`(()=>({d:document.querySelector('[data-connection-preview]').getAttribute('d'),x:window.lineReentrant.canvas.screenToFlowPosition({x:300,y:100}).x,events:window.lineReentrant.events}))()`);
  assert.equal(path.d,`M0 0 L${path.x} 0`);assert.equal(path.events.filter(e=>e.type==='connectionProgress').length,3);
  const cancelled = await exercise('path-cancel');assert.equal(cancelled.active,false);
  assert.equal(await evaluate("document.querySelector('[data-connection-preview]').style.display"),'none');
  await exercise('path-moving');
  const before = await evaluate("document.querySelector('[data-connection-preview]').getAttribute('d')");
  const progressCount = (await evaluate('window.lineReentrant.events')).filter(e=>e.type==='connectionProgress').length;
  await evaluate("window.lineReentrant.canvas.graphState.updateNode('a',{position:{x:130,y:80}})");
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const after = await evaluate("document.querySelector('[data-connection-preview]').getAttribute('d')");
  assert.equal(Number(after.match(/^M([^ ]+)/)[1])-Number(before.match(/^M([^ ]+)/)[1]),100);
  assert.equal((await evaluate('window.lineReentrant.events')).filter(e=>e.type==='connectionProgress').length,progressCount);
  await evaluate("document.querySelector('[data-handle-kind=source]').style.display='none'");
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  assert.equal(await evaluate("document.querySelector('[data-connection-preview]').style.display"),'none');
  assert.equal(await evaluate('!!window.lineReentrant.canvas.getConnectionState()'),true);
  await evaluate("document.querySelector('[data-handle-kind=source]').style.display=''");
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  assert.notEqual(await evaluate("document.querySelector('[data-connection-preview]').style.display"),'none');
  assert.equal((await evaluate('window.lineReentrant.events')).filter(e=>e.type==='connectionProgress').length,progressCount);
  console.log('Chromium custom connection renderer passed: nested update, error cleanup and replacement gesture.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
