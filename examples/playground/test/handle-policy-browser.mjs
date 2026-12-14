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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-handle-policy-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/handle-policy-browser-fixture.ts')], outfile: join(root, 'test/handle-policy-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/handle-policy-browser-fixture.css"><style>body{margin:0} #canvas,#controlled,#reentrant{width:700px;height:160px}</style></head><body><main id="canvas"></main><main id="controlled"></main><main id="reentrant"></main><script type="module" src="/dist/handle-policy-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Fit view demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Fit view fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.handlePolicyFixture && document.querySelector('#canvas [data-node-id=a]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Fit fixture did not finish loading.');
  const read = expression => evaluate(`window.handlePolicyFixture.${expression}`);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const position = async (host, id) => evaluate(`(()=>{const r=document.querySelector('#${host} [data-node-id="${id}"] [data-handle-kind]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const mouse = (type, p, buttons=0) => call('Input.dispatchMouseEvent', {type, x:p.x, y:p.y, button:'left', buttons, clickCount:type==='mousePressed'||type==='mouseReleased'?1:0});
  const a = await position('canvas','a'); const b = await position('canvas','b');
  await mouse('mouseMoved',a); await mouse('mousePressed',a,1); await mouse('mouseMoved',b,1); await mouse('mouseReleased',b);
  const pointerEvents = await read('pointer.events');
  assert.ok(pointerEvents.includes('source'), `Expected source validator, observed ${JSON.stringify(pointerEvents)}`); assert.ok(!pointerEvents.includes('target')); assert.ok(!pointerEvents.includes('global'));
  assert.equal((await read('pointer.proposals')).length,1); assert.equal((await read('pointer.canvas.getSnapshot().edges')).length,0);
  assert.ok((await read('pointer.advisories')).some(e=>e.nodeId==='b' && e.limit===0));
  const c = await position('controlled','a'); const d = await position('controlled','b');
  await mouse('mouseMoved',c); await mouse('mousePressed',c,1); await mouse('mouseReleased',c); await mouse('mouseMoved',d); await mouse('mousePressed',d,1); await mouse('mouseReleased',d);
  assert.ok((await read('click.events')).includes('target')); assert.ok(!(await read('click.events')).includes('source')); assert.ok(!(await read('click.events')).includes('global'));
  assert.equal((await read('click.proposals')).length,1); assert.equal((await read('click.canvas.getSnapshot().edges')).length,0);
  assert.ok((await read('click.advisories')).some(e=>e.nodeId==='b' && e.limit===0));
  const e = await position('reentrant','a'); const f = await position('reentrant','b');
  await mouse('mouseMoved',e); await mouse('mousePressed',e,1); await mouse('mouseReleased',e); await mouse('mouseMoved',f); await mouse('mousePressed',f,1); await mouse('mouseReleased',f);
  assert.deepEqual(await read('reentrant.canvas.getSnapshot().nodes.map(n=>n.id)'),['a']); assert.equal((await read('reentrant.proposals')).length,0);
  console.log('Chromium handle policy passed: pointer/click validator timing, advisory-only controlled proposal, reentrant removal.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
