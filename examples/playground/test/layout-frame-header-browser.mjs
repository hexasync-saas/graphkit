import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-frame-header-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    const nodes = [{ id: 'g', label: 'Group', position: { x: 20, y: 20 }, width: 250, height: 120, group: { expanded: true } }, { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 50 }, width: 40, height: 40 }];
    const canvas = createWorkflowCanvas(document.querySelector('#canvas'), { nodes, edges: [] }, { jumps: false });
    window.frameFixture = { canvas, nodes };
  `, resolveDir: root, sourcefile: 'card-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/card-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/card-fixture.css"><style>#canvas{width:1000px;height:850px}</style></head><body><div id="canvas"></div><script type="module" src="/card-fixture.js"></script></body></html>'));
  server = createServer((request, response) => { const path = request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Card fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.frameFixture && document.querySelector('[data-workflow-group-header]'))"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Card fixture did not finish loading.');
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  const result = await evaluate(`(() => {
    const header = document.querySelector('[data-workflow-group-header]');
    header.style.transform = 'scale(2)';
    const layoutWidth = header.offsetWidth; const visualWidth = header.getBoundingClientRect().width;
    const { canvas, nodes } = window.frameFixture;
    const lease = canvas.prepareGroupFlipLayout({ nodes, edges: [] }, [], { captureFrameHeaders: true });
    const size = lease.frameHeaders.get('g'); const before = lease.isCurrent();
    header.style.transform = 'translateX(50px)'; const transformed = lease.isCurrent(); lease.dispose();
    const second = canvas.prepareGroupFlipLayout({ nodes, edges: [] }, [], { captureFrameHeaders: true });
    header.textContent += ' changed'; const after = second.isCurrent();
    second.dispose(); canvas.destroy();
    return { size, layoutWidth, visualWidth, before, transformed, after };
  })()`);
  assert.equal(result.size.width, result.layoutWidth); assert.ok(result.visualWidth > result.layoutWidth);
  assert.equal(result.before, true); assert.equal(result.transformed, false); assert.equal(result.after, false);
  console.log('Chromium frame header snapshot regression passed.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
