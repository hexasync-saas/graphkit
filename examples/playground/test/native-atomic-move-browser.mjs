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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-atomic-move-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/native-atomic-move-fixture.ts')], outfile: join(root, 'test/native-atomic-move-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><body><div id="scene" style="position:relative;width:600px;height:400px;transform:translate(30px,20px) scale(2);transform-origin:0 0"><script type="module" src="/dist/native-atomic-move-fixture.js"></script></div></body></html>');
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
  let ready=false;while(!ready&&Date.now()<timeout){try{ready=await evaluate('Boolean(window.atomicMoveProbe)')}catch{}if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}assert.ok(ready);
  const supports=await evaluate(`typeof window.atomicMoveProbe.b.moveBefore==='function'`);assert.equal(supports,true,'Chromium must support native state-preserving move for this probe.');
  const p=await evaluate(`(()=>{const r=window.atomicMoveProbe.button.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});assert.equal(await evaluate('window.atomicMoveProbe.button.hasPointerCapture(1)'),true);assert.equal(await evaluate('document.activeElement===window.atomicMoveProbe.button'),true);
  await evaluate('window.atomicMoveProbe.b.moveBefore(window.atomicMoveProbe.button,null)');assert.equal(await evaluate('window.atomicMoveProbe.button.hasPointerCapture(1)'),true,'moveBefore retains capture');assert.equal(await evaluate('document.activeElement===window.atomicMoveProbe.button'),true,'moveBefore retains focus');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+10,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+10,y:p.y,button:'left',clickCount:1});assert.ok((await evaluate('window.atomicMoveProbe.getCounts()')).moves>0);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});assert.equal(await evaluate('window.atomicMoveProbe.button.hasPointerCapture(1)'),true);
  await evaluate('window.atomicMoveProbe.a.append(window.atomicMoveProbe.button)');assert.equal(await evaluate('window.atomicMoveProbe.button.hasPointerCapture(1)'),false,'append loses capture');assert.equal(await evaluate('document.activeElement===window.atomicMoveProbe.button'),false,'append loses focus');await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});
  console.log('Chromium atomic move probe passed: moveBefore preserves native focus/capture; append loses both.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
