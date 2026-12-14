import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH; if (!executable) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url))); const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-group-layout-'));
let server; let chrome; let socket; let chromeError;
try {
  // Everything is built in memory from source: the runner neither needs nor changes demo/dist.
  const bundle = await build({ entryPoints: [join(root, 'demo/group-layout.ts')], bundle: true, format: 'esm', outdir: join(root, 'demo/dist'), write: false, logLevel: 'silent', plugins: [{ name: 'graphkit-src', setup(b) { b.onResolve({ filter: /^@beehexa\/graphkit\/theme\.css$/ }, () => ({ path: join(root, '../../packages/graphkit/styles/theme.css') })); b.onResolve({ filter: /^@beehexa\/graphkit(\/whiteboard-geometry-worker)?$/ }, a => ({ path: join(root, '../../packages/graphkit/src', (a.path.slice('@beehexa/graphkit/'.length) || 'index') + '.ts') })); } }] });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents])); files.set('/group-layout.html', await readFile(join(root, 'demo/group-layout.html')));
  server = createServer((request, response) => { const content = files.get(request.url); const type = request.url.endsWith('.html') ? 'text/html; charset=utf-8' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript'; response.writeHead(content ? 200 : 404, { 'content-type': type }); response.end(content); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const { port: pagePort } = server.address();
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${pagePort}/group-layout.html`], { stdio: 'ignore' }); chrome.on('error', error => { chromeError = error; });
  const deadline = Date.now() + 15000; let port;
  while (!port && Date.now() < deadline) { if (chromeError) throw chromeError; try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  assert.ok(port, 'Chromium did not open its debugging endpoint.'); let target;
  while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${pagePort}/group-layout.html`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(target); socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; const handler = event => { const message = JSON.parse(event.data); if (message.id !== id) return; socket.removeEventListener('message', handler); if (message.error) reject(new Error(message.error.message)); else resolve(message.result); }; socket.addEventListener('message', handler); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  await call('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
  let ready = false; while (!ready && Date.now() < deadline) { try { ready = await evaluate("Boolean(document.querySelector('[data-group-toggle=retry]'))"); } catch { /* loading */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(ready);
  const click = async selector => { const point = await evaluate(`(() => { const rect = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }; })()`); await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point }); await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }); };
  const status = () => evaluate("document.querySelector('#status').textContent");
  const waitStatus = async expected => { let text; for (let i = 0; i < 100; i++) { text = await status(); if (text === expected) return; await new Promise(resolve => setTimeout(resolve, 30)); } assert.equal(text, expected); };
  const saved = () => evaluate("(() => { const r = document.querySelector('[data-node-id=saved]').getBoundingClientRect(); return { x:r.x, y:r.y }; })()");
  const roomyWidth = () => evaluate("parseFloat(document.querySelector('[data-node-id=roomy]').style.width)");
  const initialRoomyWidth = await roomyWidth(); assert.equal(initialRoomyWidth, 650);
  const before = await saved();
  await evaluate("document.querySelector('#decision').value='reject'"); await click('[data-group-toggle=retry]'); await waitStatus('Group layout rejected.'); assert.equal(await evaluate("document.querySelector('[data-group-toggle=retry]').getAttribute('aria-expanded')"), 'false'); assert.equal(await roomyWidth(), initialRoomyWidth);
  await evaluate("document.querySelector('#decision').value='defer'"); await click('[data-group-toggle=retry]'); await waitStatus('Group layout proposed; waiting for the host.'); assert.equal(await evaluate("document.querySelector('[data-group-toggle=retry]').getAttribute('aria-expanded')"), 'false');
  await click('#undo'); await waitStatus('Undo: empty.'); assert.equal(await evaluate("document.querySelector('#accept-proposal').disabled"), true);
  await click('[data-group-toggle=retry]'); await waitStatus('Group layout proposed; waiting for the host.');
  await click('#accept-proposal'); await waitStatus('Group layout applied.'); assert.equal(await evaluate("document.querySelector('[data-group-toggle=retry]').getAttribute('aria-expanded')"), 'true'); assert.deepEqual(await saved(), before); const fittedRoomyWidth = await roomyWidth(); assert.ok(fittedRoomyWidth < initialRoomyWidth, `Expected roomy group to shrink, got ${fittedRoomyWidth}`);
  const routeBounds = await evaluate(`(() => { const frame = document.querySelector('[data-node-id=retry]').getBoundingClientRect(); const edge = document.querySelector('[data-edge-id=retry-edge]').getBoundingClientRect(); return { frame: {left:frame.left,right:frame.right,top:frame.top,bottom:frame.bottom}, edge: {left:edge.left,right:edge.right,top:edge.top,bottom:edge.bottom} }; })()`);
  assert.ok(routeBounds.edge.left >= routeBounds.frame.left && routeBounds.edge.right <= routeBounds.frame.right && routeBounds.edge.top >= routeBounds.frame.top && routeBounds.edge.bottom <= routeBounds.frame.bottom, `Retry lane must stay inside the frame: ${JSON.stringify(routeBounds)}`);
  await click('#undo'); await waitStatus('Undo: committed.'); assert.equal(await evaluate("document.querySelector('[data-group-toggle=retry]').getAttribute('aria-expanded')"), 'false'); assert.equal(await roomyWidth(), initialRoomyWidth);
  await click('#redo'); await waitStatus('Redo: committed.'); assert.equal(await evaluate("document.querySelector('[data-group-toggle=retry]').getAttribute('aria-expanded')"), 'true'); assert.equal(await roomyWidth(), fittedRoomyWidth);
  console.log('Chromium group layout accept/reject/defer and undo/redo passed.');
} finally {
  socket?.close(); if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) return resolve(); const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
