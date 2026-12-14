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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-edge-label-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    const host = document.querySelector('#canvas');
    window.resizeCanvas = createWorkflowCanvas(host, {nodes:[{id:'a', label:'A', position:{x:100,y:100}, width:240, height:160, selected:true, resizable:true, handles:[{id:'h',kind:'source',side:'top',position:{x:60,y:0}}]}],edges:[]}, {jumps:false,zIndexMode:'manual'});
`, resolveDir: root, sourcefile: 'edge-label-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/edge-label-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/edge-label-fixture.css"><style>#canvas{width:900px;height:500px}</style></head><body><div id="canvas"></div><script type="module" src="/edge-label-fixture.js"></script></body></html>'));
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
  if (!target) throw new Error('Edge label fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  await call('Page.enable');
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.resizeCanvas && document.querySelector('[data-resize-line=e]'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Resize fixture did not load');
  const query = async () => evaluate(`(() => { const n=document.querySelector('[data-node-id=a]'); const line=n.querySelector('[data-resize-line=e]'); const handle=n.querySelector('[data-handle-id=h]'); const l=line.getBoundingClientRect(), h=handle.getBoundingClientRect(); return {width:window.resizeCanvas.getSnapshot().nodes[0].width, x:l.left+l.width/2, y:l.top+l.height*.25, hit:document.elementFromPoint(l.left+l.width/2,l.top+l.height*.25)?.getAttribute('data-resize-line'), handleHit:document.elementFromPoint(h.left+h.width/2,h.top+h.height/2)?.getAttribute('data-handle-id')}; })()`);
  const before = await query(); assert.equal(before.hit, 'e'); assert.equal(before.handleHit, 'h');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:before.x,y:before.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:before.x+20,y:before.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:before.x+20,y:before.y,button:'left',buttons:0,clickCount:1});
  const after = await query(); assert.equal(after.width, before.width+20); assert.equal(after.handleHit,'h');
  await evaluate('window.resizeCanvas.setViewport({x:0,y:0,zoom:0.5})');
  const zoom = await query(); assert.equal(zoom.hit, 'e'); assert.equal(zoom.handleHit, 'h');
  await evaluate(`(() => { const graph=window.resizeCanvas.getSnapshot(); graph.nodes.push({id:'cover',label:'Cover',position:{x:340,y:100},width:100,height:160,zIndex:100}); window.resizeCanvas.setGraph(graph); })()`);
  const occluded = await query(); assert.notEqual(occluded.hit, 'e', 'Higher node must retain native hit priority');
  await evaluate(`(() => { const graph=window.resizeCanvas.getSnapshot(); graph.nodes=graph.nodes.filter(n=>n.id!=='cover').map(n=>({...n,selected:false,resizeVisible:true})); window.resizeCanvas.setGraph(graph); window.resizeEvents=[]; window.resizeCanvas.on('resize',e=>window.resizeEvents.push(e.outcome??e.type)); })()`);
  const visible = await query(); assert.equal(visible.hit,'e');
  await evaluate("document.querySelector('[data-resize-handle=e]').focus()");
  assert.equal(await evaluate("document.activeElement?.getAttribute('data-resize-handle')"),'e');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:visible.x,y:visible.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:visible.x+10,y:visible.y,button:'left',buttons:1});
  await evaluate("window.resizeCanvas.graphState.updateNode('a',{resizeVisible:false})");
  assert.equal(await evaluate("document.activeElement?.getAttribute('data-resize-handle')"),null);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:visible.x+10,y:visible.y,button:'left',buttons:0,clickCount:1});
  assert.ok((await evaluate('window.resizeEvents')).includes('cancelled')); assert.equal((await query()).width,visible.width);
  console.log('Chromium resize line pointer, native handle priority, zoom, stacking, visibility and cancellation passed.');
} finally {
  socket?.close(); chrome?.kill(); if (chrome && chrome.exitCode === null) await new Promise(resolve => chrome.once('exit', resolve)); if (server) await new Promise(resolve => server.close(resolve)); await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
