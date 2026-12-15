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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-flip-transform-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '../../packages/graphkit/src/canvas.ts';
import { createWorkflowLayeredLayout } from '../../packages/graphkit/src/layout-layered.ts';
Object.assign(window,{probe:{async run(){const host=document.querySelector<HTMLElement>('#canvas')!;const nodes=[{id:'g',label:'Group',position:{x:30,y:30},width:200,height:80,group:{expanded:false}},{id:'a',label:'A',parentId:'g',position:{x:0,y:0},width:50,height:30}];const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{jumps:false});const header=host.querySelector<HTMLElement>('[data-node-id=g] [data-workflow-group-header]')!;const sheet=document.createElement('style');sheet.textContent='[data-workflow-group-framed=true]{transform:translateX(50px)}';document.head.append(sheet);const before=header.getBoundingClientRect();const id=canvas.requestGroupToggle('g')!;const next={nodes:nodes.map(n=>n.id==='g'?{...n,group:{expanded:true}}:n),edges:[]};const lease=canvas.prepareGroupFlipLayout(next,['g'],{captureFrameHeaders:true});const adapter=createWorkflowLayeredLayout({pinned:lease.plan.pinned,headerAnchors:lease.plan.headerAnchors,headerOffset:lease.headerOffset,frameGrowth:{headers:lease.frameHeaders!}});const out=await adapter(lease.plan.graph,{direction:'down',signal:new AbortController().signal});const by=new Map(out.map(x=>[x.id,x]));const graph={nodes:next.nodes.map(n=>({...n,...by.get(n.id)})),edges:[]};const accepted=canvas.applyGroupLayout(id,graph);await new Promise(requestAnimationFrame);const after=header.getBoundingClientRect();const result={before:{x:before.x,y:before.y,width:before.width},after:{x:after.x,y:after.y,width:after.width},accepted};lease.dispose();canvas.destroy();return result},destroy(){}}});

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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.probe)"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Card fixture did not finish loading.');
  const result = await evaluate('window.probe.run()');
  assert.equal(result.accepted, true); assert.equal(result.after.x, result.before.x); assert.equal(result.after.y, result.before.y);
  console.log('Chromium transformed group flip anchor regression passed.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
