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
    window.resizeCanvas = createWorkflowCanvas(host, {nodes:[{id:'a', label:'A', position:{x:100,y:100}, width:240, height:160, selected:true, resizable:true, resizeAxes:{lines:{e:'horizontal'}}, handles:[{id:'h',kind:'source',side:'top',position:{x:60,y:0}}]}],edges:[]}, {jumps:false,zIndexMode:'manual'});
    window.resizeAudit=[]; window.resizeCanvas.on('resize', e => { if (e.state.axisPlan) { e.state.axisPlan.initial.x=999; e.state.axisPlan.childOffset.x=999; } }); window.resizeCanvas.on('resize', e => { if(e.state.axisPlan) window.resizeAudit.push({type:e.type,x:e.state.axisPlan.initial.x,child:e.state.axisPlan.childOffset.x,nativeType:e.nativeEvent?.type,trusted:e.nativeEvent?.isTrusted}); });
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
  const point=await evaluate(`(() => {const line=document.querySelector('[data-resize-line=e]');const rect=line.getBoundingClientRect();return {x:rect.left+rect.width/2,y:rect.top+rect.height*.25,hit:document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height*.25)?.getAttribute('data-resize-line')};})()`);
  assert.equal(point.hit,'e');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:point.x,y:point.y,button:'left',buttons:1,clickCount:1});
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x+20,y:point.y,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:point.x+20,y:point.y,button:'left',buttons:0,clickCount:1});
  const events=await evaluate('window.resizeAudit');
  assert.deepEqual(events.map(e=>e.type),['resizeStart','resize','resizeEnd']);
  assert.deepEqual(events.map(e=>e.nativeType),['pointerdown','pointermove','pointerup']);
  assert.ok(events.every(e=>e.trusted && e.x!==999 && e.child!==999),JSON.stringify(events));
  console.log('Trusted Chromium resize events isolate axis state and retain native pointer events.');
} finally {
  socket?.close(); chrome?.kill(); if (chrome && chrome.exitCode === null) await new Promise(resolve => chrome.once('exit', resolve)); if (server) await new Promise(resolve => server.close(resolve)); await rm(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
