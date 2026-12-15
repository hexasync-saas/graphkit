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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-canvas-occlusion-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/canvas-control-occlusion-fixture.ts')], outfile: join(root, 'test/canvas-control-occlusion-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/canvas-control-occlusion-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/canvas-control-occlusion-fixture.js"></script></body></html>');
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
  let ready=false; while(!ready&&Date.now()<timeout){try{ready=await evaluate('Boolean(window.canvasOcclusion)')}catch{} if(!ready)await new Promise(resolve=>setTimeout(resolve,50));} assert.ok(ready);
  await evaluate(`(() => {const t=document.querySelector('[data-group-toggle=group]').getBoundingClientRect(); const p=window.canvasOcclusion.screenToFlowPosition({x:t.left+t.width/2,y:t.top+t.height/2}); const s=window.canvasOcclusion.getSnapshot(); window.canvasOcclusion.setGraph({...s,nodes:s.nodes.map(n=>n.id==='child'?{...n,position:{x:p.x-60,y:p.y-50}}:n)});})()`);
  const hit=selector=>evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {node:e?.closest('[data-node-id]')?.dataset.nodeId??null,toggle:e?.dataset.groupToggle??null,resize:e?.dataset.resizeHandle??null};})()`);
  assert.equal((await hit('[data-group-toggle=group]')).toggle,'group','Parent toggle remains above child resize.');
  await evaluate(`(() => {const t=document.querySelector('[data-group-toggle=group]').getBoundingClientRect();const p=window.canvasOcclusion.screenToFlowPosition({x:t.left+t.width/2,y:t.top+t.height/2});const s=window.canvasOcclusion.getSnapshot();window.canvasOcclusion.setGraph({...s,nodes:s.nodes.map(n=>n.id==='other'?{...n,position:{x:p.x-10,y:p.y-10},width:20,height:20}:n)});})()`);
  assert.equal((await hit('[data-group-toggle=group]')).node,'other','Higher unrelated node wins over parent toggle.');
  await evaluate(`(() => {const s=window.canvasOcclusion.getSnapshot();window.canvasOcclusion.setGraph({...s,nodes:s.nodes.map(n=>n.id==='other'?{...n,position:{x:500,y:300}}:n)});})()`);
  assert.equal((await hit('[data-group-toggle=group]')).toggle,'group','Moving blocker away restores toggle.');
  await evaluate(`(() => {const t=document.querySelector('[data-workflow-control-owner=child] [data-resize-handle=e]').getBoundingClientRect();const p=window.canvasOcclusion.screenToFlowPosition({x:t.left+t.width/2,y:t.top+t.height/2});const s=window.canvasOcclusion.getSnapshot();window.canvasOcclusion.setGraph({...s,nodes:s.nodes.map(n=>n.id==='other'?{...n,position:{x:p.x-10,y:p.y-10},width:20,height:20}:n)});})()`);
  assert.equal((await hit('[data-workflow-control-owner=child] [data-resize-handle=e]')).node,'other','Higher unrelated node wins over child resize.');
  await evaluate(`(() => {const canvas=window.canvasOcclusion;const t=document.querySelector('[data-group-toggle=group]').getBoundingClientRect();const p=canvas.screenToFlowPosition({x:t.left+t.width/2,y:t.top+t.height/2});const scene=document.querySelector('[data-workflow-scene]');const host=document.createElement('button');host.id='host-hit';Object.assign(host.style,{position:'absolute',left:(p.x-10)+'px',top:(p.y-10)+'px',width:'20px',height:'20px',zIndex:'1000',clipPath: "path('M0 0 Q10 0 20 0 L20 20 L0 20 Z')"});scene.append(host);canvas.setControlOccluders([{id:'host',kind:'overlay',zIndex:1000,bounds:{x:p.x-10,y:p.y-10,width:20,height:20},path:[{type:'M',x:p.x-10,y:p.y-10},{type:'Q',cx:p.x,cy:p.y-10,x:p.x+10,y:p.y-10},{type:'L',x:p.x+10,y:p.y+10},{type:'L',x:p.x-10,y:p.y+10},{type:'Z'}]}]);})()`);
  assert.equal(await evaluate(`(() => {const r=document.querySelector('[data-group-toggle=group]').getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.id})()`),'host-hit','Public API makes the exact host outline receive native hit.');
  await evaluate(`window.canvasOcclusion.setControlOccluders([{id:'curve',kind:'edge',zIndex:1000,unresolvedReason:'outline unavailable'}])`);
  assert.equal((await hit('[data-group-toggle=group]')).toggle,'group','Unresolved region preserves prior control hit.');
  assert.equal(await evaluate(`window.canvasOcclusion.getUnresolvedControlOccluders()[0].id`),'curve');
  console.log('Chromium canvas occlusion passed: parent/child priority and unrelated node hit order.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
