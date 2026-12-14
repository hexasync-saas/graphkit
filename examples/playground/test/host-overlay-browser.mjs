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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-host-overlay-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/host-overlay-browser-fixture.ts')], outfile: join(root, 'test/host-overlay-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/host-overlay-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/host-overlay-browser-fixture.js"></script></body></html>');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.hostOverlayCanvas)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Host overlay fixture did not load.');
  const hitTarget = (dx,dy) => evaluate(`(() => { const r=document.querySelector('[data-node-id=high]').getBoundingClientRect(); const hit=document.elementFromPoint(r.left+${dx},r.top+${dy}); return {owner:hit?.closest('[data-workflow-control-key]')?.dataset.workflowControlKey ?? null, node:hit?.closest('[data-node-id]')?.dataset.nodeId ?? null, tag:hit?.tagName}; })()`);
  assert.deepEqual(await hitTarget(120,60), {owner:null,node:'high',tag:'DIV'}, 'Blank area passes through to node.');
  assert.equal((await hitTarget(10,10)).owner, 'custom', 'Interactive button receives input.');
  await evaluate(`(() => { const state=window.hostOverlayCanvas.getSnapshot(); window.hostOverlayCanvas.setGraph({...state,nodes:[...state.nodes,{id:'low',label:'Low',position:{x:350,y:50},zIndex:0},{id:'mid',label:'Mid',position:{x:350,y:250},zIndex:50}]}); })()`);
  assert.equal((await hitTarget(10,10)).owner, 'custom', 'Unrelated graph levels preserve ordering.');
  await evaluate(`window.hostOverlay.update('high','custom',undefined,{bounds:{x:60,y:60,width:180,height:100},zIndex:5})`);
  assert.equal((await hitTarget(10,10)).node, 'high', 'Logical host z below node places it underneath.');
  await evaluate(`window.hostOverlay.update('high','custom',undefined,{bounds:{x:1000,y:60,width:180,height:100},zIndex:105})`);
  const widths = await evaluate(`(async () => { const width=async () => (await createImageBitmap(await window.hostOverlayCanvas.exportPng())).width; const visible=await width(); window.hostOverlay.update('high','custom',undefined,{bounds:{x:1000,y:60,width:180,height:100},zIndex:105,visible:false}); return {visible,hidden:await width()}; })()`);
  assert.ok(widths.visible > widths.hidden + 400, 'Visible host visual extends PNG bounds, hidden content does not.');
  await evaluate(`(() => { const state=window.hostOverlayCanvas.getSnapshot(); window.hostOverlayCanvas.setGraph({...state,nodes:state.nodes.filter(n => n.id !== 'high')}); })()`);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-workflow-control-key=custom]'))"), true, 'Host retains ownership after node removal.');
  console.log('Chromium host overlay regression passed: logical z order, blank pointer pass-through, PNG bounds and host ownership.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
