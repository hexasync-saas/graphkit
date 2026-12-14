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
  const bundle=await build({entryPoints:[join(root,'demo/main.ts')],outdir:join(root,'test/dist'),bundle:true,format:'esm',write:false,logLevel:'silent'});
  const files=new Map(bundle.outputFiles.map(file=>[`/dist/${basename(file.path)}`,file.contents]));
  files.set('/',await readFile(join(root,'demo/index.html')));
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
  let ready=false;while(!ready&&Date.now()<timeout){try{ready=await evaluate("!!document.querySelector('[data-node-id=fetch]')")}catch{}if(!ready)await new Promise(r=>setTimeout(r,50));}assert.ok(ready);
  await evaluate(`(()=>{document.querySelector('[data-node-id=fetch]').click();document.querySelector('#create-group').click()})()`);
  const measure=()=>evaluate(`(()=>{const n=document.querySelector('[data-node-id=group-1] [data-workflow-group-header]') ?? document.querySelector('[data-node-id=group-1]');const r=n.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}})()`);
  const before=await measure();await evaluate("document.querySelector('[data-group-toggle=group-1]').click()");const collapsed=await measure();await evaluate("document.querySelector('#undo-group').click()");const undone=await measure();await evaluate("document.querySelector('#redo-group').click()");const redone=await measure();
  for (const point of [collapsed,undone,redone]) { assert.ok(Math.abs(point.x-before.x)<.01, 'Group header x must remain anchored'); assert.ok(Math.abs(point.y-before.y)<.01, 'Group header y must remain anchored'); }
  assert.equal(await evaluate("document.querySelector('#group-status').textContent"),'Redo: committed.');
  console.log('Chromium group toggle/undo/redo header anchor passed.');
} finally {socket?.close();chrome?.kill();if(chrome&&chrome.exitCode===null)await new Promise(r=>chrome.once('exit',r));if(server)await new Promise(r=>server.close(r));await rm(userDataDir,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
