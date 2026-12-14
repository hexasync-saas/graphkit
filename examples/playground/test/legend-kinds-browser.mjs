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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-legend-kinds-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/legend-kinds-browser-fixture.ts')], outfile: join(root, 'test/legend-kinds-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/legend-kinds-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/legend-kinds-browser-fixture.js"></script></body></html>');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.legendKindsCanvas)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Stacking fixture did not load.');
  await call('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
  const point=await evaluate(`(() => {const r=document.querySelector('button[aria-label="Legend"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await call('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
  assert.match(await evaluate('document.querySelector(".graphkit-legend").textContent'),/Input/);
  assert.equal(await evaluate('document.querySelector(".graphkit-legend").hidden'), false);
  await evaluate('document.querySelector(".graphkit-legend button").focus()');
  assert.equal(await evaluate(`document.activeElement?.getAttribute('aria-label')`), 'Close legend', 'legend close button receives focus');
  const before=await evaluate('window.legendKindsCanvas.getSnapshot()');
  await evaluate(`window.legendKindsCanvas.setLegendKinds([{kind:'next',label:'Next',shape:'stadium'}])`);
  assert.match(await evaluate('document.querySelector(".graphkit-legend").textContent'),/Next/);
  assert.equal(await evaluate(`document.activeElement?.getAttribute('aria-label')`),'Close legend');
  assert.deepEqual(await evaluate('window.legendKindsCanvas.getSnapshot()'),before);
  const narrow=await evaluate(`(async()=>{
    const host=document.querySelector('#canvas');host.style.width='240px';host.style.height='200px';
    window.legendKindsCanvas.setLegendKinds(Array.from({length:8},(_,i)=>({kind:'kind'+i,label:'Longunbrokenlegendidentifier'+i})));
    await new Promise(resolve=>requestAnimationFrame(resolve));const root=host.querySelector('.graphkit-canvas');const legend=host.querySelector('.graphkit-legend');const scroll=legend.parentElement;const close=legend.querySelector('button');close.focus();
    const a=root.getBoundingClientRect(),b=scroll.getBoundingClientRect(),c=close.getBoundingClientRect();const focused=document.activeElement===close;
    scroll.scrollTop=scroll.scrollHeight;const last=[...legend.querySelectorAll('li')].at(-1).getBoundingClientRect();const before=window.legendKindsCanvas.getViewport();const wheel=new WheelEvent('wheel',{deltaY:20,bubbles:true,cancelable:true});legend.dispatchEvent(wheel);const after=window.legendKindsCanvas.getViewport();
    return {inside:b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom,closeVisible:c.top>=b.top&&c.bottom<=b.bottom,focused,scrolls:scroll.scrollHeight>scroll.clientHeight,lastVisible:last.top>=b.top&&last.bottom<=b.bottom,wheelNative:!wheel.defaultPrevented,viewportUnchanged:JSON.stringify(before)===JSON.stringify(after)};
  })()`);
  assert.deepEqual(narrow,{inside:true,closeVisible:true,focused:true,scrolls:true,lastVisible:true,wheelNative:true,viewportUnchanged:true},'Legend must remain visible and scrollable in a narrow canvas.');
  await evaluate('window.legendKindsCanvas.destroy()'); assert.equal(await evaluate('document.querySelector(".graphkit-legend")'),null);
  console.log('Chromium legend kinds: controlled graph, runtime focus and teardown passed.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
