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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-stacking-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/stacking-browser-fixture.ts')], outfile: join(root, 'test/stacking-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/stacking-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/stacking-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/help-parity.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Help parity demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Help fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.stackingCanvas)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Stacking fixture did not load.');
  const winner = () => evaluate(`(() => { const rect = document.querySelector('[data-node-id=high]').getBoundingClientRect(); return document.elementFromPoint(rect.left+40,rect.top+40)?.closest('[data-node-id]')?.dataset.nodeId; })()`);
  assert.equal(await winner(), 'high', 'Higher node must receive hit testing at overlap.');
  await evaluate(`(() => { const state = window.stackingCanvas.getSnapshot(); window.stackingCanvas.setGraph({...state,nodes:state.nodes.map(n => n.id === 'low' ? {...n,zIndex:10} : n)}); })()`);
  assert.equal(await winner(), 'low', 'Changing z level must change the actual hit target.');
  const edgeInfo = await evaluate(`(() => { const hit=document.querySelector('[data-edge-hit=edge]'); const path=document.querySelector('[data-edge-id=edge]'); const p=hit.getPointAtLength(hit.getTotalLength()/2); const m=hit.getScreenCTM(); const point=new DOMPoint(p.x,p.y).matrixTransform(m); return {target:document.elementFromPoint(point.x,point.y)?.getAttribute('data-edge-hit'),marker:path.getAttribute('marker-end'),parent:hit.closest('[data-workflow-edge-layer]')?.dataset.workflowEdgeLayer}; })()`);
  assert.equal(edgeInfo.target, 'edge', 'Edge hit path must remain interactive in its SVG layer.');
  assert.ok(edgeInfo.marker && edgeInfo.parent, 'Edge layer retains the marker reference.');
  const png = await evaluate(`window.stackingCanvas.exportPng().then(blob => ({size:blob.size,type:blob.type}))`);
  assert.ok(png.size > 100 && png.type === 'image/png', 'Layered scene must export PNG.');
  const markerPixels = await evaluate(`(async () => {
    const first = await window.stackingCanvas.exportPng();
    const markerId = document.querySelector('[data-edge-id=edge]').getAttribute('marker-end').match(/#([^)]*)/)[1];
    document.getElementById(markerId).replaceChildren();
    const second = await window.stackingCanvas.exportPng();
    const a = await createImageBitmap(first), b = await createImageBitmap(second);
    const surface = document.createElement('canvas'); surface.width = a.width; surface.height = a.height;
    const ctx = surface.getContext('2d'); ctx.drawImage(a,0,0); const before = ctx.getImageData(0,0,a.width,a.height).data;
    ctx.clearRect(0,0,a.width,a.height); ctx.drawImage(b,0,0); const after = ctx.getImageData(0,0,b.width,b.height).data;
    let count=0; for(let i=0;i<before.length;i+=4) if(before[i]!==after[i] || before[i+1]!==after[i+1] || before[i+2]!==after[i+2] || before[i+3]!==after[i+3]) count++;
    return count;
  })()`);
  assert.ok(markerPixels > 0, 'The exported PNG contains rendered marker pixels.');
  const missing = await evaluate(`(async () => {
    const markerId = document.querySelector('[data-edge-id=edge]').getAttribute('marker-end').match(/#([^)]*)/)[1];
    document.getElementById(markerId).remove();
    return window.stackingCanvas.exportPng().then(() => '', error => error.message);
  })()`);
  assert.match(missing, /^Missing SVG definition/, 'Export must fail rather than omit a missing marker silently.');
  console.log('Chromium stacking regression passed: overlap hit order, edge hit/marker and PNG export.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
