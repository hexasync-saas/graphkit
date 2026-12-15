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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-default-edge-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/default-edge-browser-fixture.ts')], outfile: join(root, 'test/default-edge-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/default-edge-browser-fixture.css"><style>body{margin:0} #canvas{margin:73px 0 0 91px;width:700px;height:400px}</style></head><body><main id="canvas"></main><script type="module" src="/dist/default-edge-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Default edge demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Default edge fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.defaultEdgeFixture && document.querySelector('[data-edge-id=one]')?.getAttribute('d'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Default edge fixture did not finish loading.');
  const read = expression => evaluate(`window.defaultEdgeFixture.${expression}`);
  const marker = id => evaluate(`(() => {const edge=document.querySelector('[data-edge-id="'+${JSON.stringify(id)}+'"]'); const ref=edge.getAttribute('marker-end').slice(5,-1); return document.querySelector('marker[id="'+ref+'"] path').getAttribute('fill');})()`);
  const ink = id => evaluate(`(() => {const edge=document.querySelector('[data-edge-id="'+${JSON.stringify(id)}+'"]'); const ref=edge.getAttribute('marker-end').slice(5,-1); return getComputedStyle(document.querySelector('marker[id="'+ref+'"] path')).fill;})()`);
  const token = name => evaluate(`(() => {const probe=document.createElement('i');probe.style.color='var(${name})';document.body.append(probe);const color=getComputedStyle(probe).color;probe.remove();return color;})()`);
  assert.equal(await evaluate("document.querySelector('[data-edge-label=one]').textContent"),'Default');
  assert.equal(await evaluate("document.querySelector('[data-edge-label=two]').textContent"),'Override');
  assert.equal(await evaluate("document.querySelector('[data-edge-hit=one]').getAttribute('aria-disabled')"),'true');
  assert.equal(await evaluate("document.querySelector('[data-edge-id=two]').getAttribute('marker-start')"),null);
  assert.equal(await evaluate("document.querySelectorAll('[data-reconnect-edge=one]').length"),0);
  assert.equal(await evaluate("document.querySelectorAll('[data-reconnect-edge=two]').length"),2);
  const paths = await evaluate("['one','two'].map(id=>document.querySelector('[data-edge-id='+id+']').getAttribute('d'))"); assert.notEqual(paths[0],paths[1]);
  const snapshot=await read('canvas.getSnapshot()'); assert.equal(snapshot.edges[0].type,undefined); assert.equal(snapshot.edges[0].label,undefined);
  assert.equal(await marker('one'),'rebeccapurple');
  await read("canvas.graphState.updateEdge('one',{selected:true})"); assert.equal(await marker('one'),'var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))'); assert.equal(await ink('one'),await token('--bh-diagram-selection-ring'));
  await read("canvas.graphState.updateEdge('one',{selected:false,variant:'failure'})"); assert.equal(await marker('one'),'var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))'); const lightFailure=await ink('one'); assert.equal(lightFailure,await token('--bh-color-text-danger'));
  await evaluate("document.documentElement.dataset.theme='dark'"); assert.equal(await ink('one'),await token('--bh-color-text-danger')); assert.notEqual(await ink('one'),lightFailure,'The failure marker must follow the theme.');
  await evaluate("document.querySelector('.graphkit-canvas').style.setProperty('--graphkit-edge-failure','rgb(1, 2, 3)')"); assert.equal(await ink('one'),'rgb(1, 2, 3)','A host edge token must reach the marker.'); await evaluate("document.querySelector('.graphkit-canvas').style.removeProperty('--graphkit-edge-failure')");
  await read("canvas.graphState.updateEdge('one',{variant:'default'})");
  await read("canvas.setDefaultEdgeOptions({label:'Changed',markerEnd:{type:'arrow',color:'orange',width:13,height:11}})");
  assert.equal(await evaluate("document.querySelector('[data-edge-label=one]').textContent"),'Changed');
  assert.equal(await evaluate("(() => {const p=document.querySelector('[data-edge-id=one]');const id=p.getAttribute('marker-end').slice(5,-1); const m=document.querySelector('marker[id=\"'+id+'\"]'); return m.getAttribute('markerWidth')+':'+m.querySelector('path').getAttribute('stroke');})()"),'13:orange');
  await read("canvas.graphState.updateEdge('two',{hidden:false})"); await read("canvas.setDefaultEdgeOptions({hidden:true})");
  assert.equal(await evaluate("document.querySelector('[data-edge-id=one]')"),null); assert.ok(await evaluate("Boolean(document.querySelector('[data-edge-id=two]'))"));
  await read('canvas.destroy()'); console.log('Chromium default edges passed: shape, overrides, snapshots, selection and marker semantic colors.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
