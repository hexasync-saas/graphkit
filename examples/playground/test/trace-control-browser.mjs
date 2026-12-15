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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-trace-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    const graph={nodes:[{id:'a',label:'Alpha',position:{x:20,y:100}},{id:'b',label:'Beta',position:{x:320,y:100}}],edges:[{id:'ab',source:'a',target:'b'}]};
    window.firstTraceCanvas=createWorkflowCanvas(document.querySelector('#first'),graph);
    window.secondTraceCanvas=createWorkflowCanvas(document.querySelector('#second'),graph);
    window.firstTraceCanvas.trace('a',{direction:'out',depth:1});
    window.secondTraceCanvas.trace('b',{direction:'in',depth:1});
  `, resolveDir: root, sourcefile: 'trace-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/trace-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/trace-fixture.css"><style>#first,#second{width:850px;height:300px}</style></head><body><div id="first"></div><div id="second"></div><script type="module" src="/trace-fixture.js"></script></body></html>'));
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
  if (!target) throw new Error('Trace fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.firstTraceCanvas && document.querySelectorAll('[data-workflow-trace]').length === 2)"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Trace fixture did not finish loading.');
  const key = async (name, code, windowsVirtualKeyCode) => { await call('Input.dispatchKeyEvent', { type:'keyDown', key:name, code, windowsVirtualKeyCode, ...(name === 'Enter' ? {text:'\r',unmodifiedText:'\r'} : {}) }); await call('Input.dispatchKeyEvent', { type:'keyUp', key:name, code, windowsVirtualKeyCode }); };
  await evaluate("document.querySelector('#first [data-workflow-trace] input[type=number]').focus()");
  await evaluate("window.firstTraceCanvas.trace('a',{direction:'out',depth:'all'})");
  assert.equal(await evaluate("document.activeElement?.matches('#first [data-trace-all]')"), true, 'Host update to All must move focus from disabled depth to the checkbox.');
  assert.equal(await evaluate("document.querySelector('#first [data-trace-all]').checked"), true);
  assert.equal(await evaluate("document.querySelector('#second [data-trace-all]').checked"), false, 'Second canvas must remain independent.');
  await key(' ', 'Space', 32);
  assert.equal(await evaluate("document.querySelector('#first [data-trace-all]').checked"), false, 'Space must toggle the native checkbox.');
  assert.equal(await evaluate("document.activeElement?.matches('#first [data-trace-all]')"), true);
  await evaluate("window.firstTraceCanvas.setTexts({trace:{title:'Truy vết',depth:'Độ sâu',all:'Tất cả',clear:'Xóa'}})");
  assert.equal(await evaluate("document.querySelector('#first [data-workflow-trace]').getAttribute('aria-label')"), 'Truy vết');
  assert.equal(await evaluate("document.querySelector('#first [data-workflow-trace] input[type=number]').getAttribute('aria-label')"), 'Độ sâu');
  assert.equal(await evaluate("document.querySelector('#first [data-trace-clear]').textContent"), 'Xóa Esc');
  assert.equal(await evaluate("document.querySelector('#first [data-trace-clear] kbd').textContent"), 'Esc', 'Clear must show its key in a keycap.');
  assert.equal(await evaluate("document.activeElement?.matches('#first [data-trace-all]')"), true, 'Locale update must preserve focus.');
  await evaluate("document.querySelector('#first [data-trace-clear]').focus()"); assert.equal(await evaluate("document.activeElement?.matches('#first [data-trace-clear]')"), true); await key(' ', 'Space', 32);
  assert.equal(await evaluate("document.querySelector('#first [data-workflow-trace]').hidden"), true);
  assert.equal(await evaluate("document.activeElement?.classList.contains('graphkit-canvas')"), true, 'Clearing from the focused control must restore canvas focus.');
  assert.equal(await evaluate("document.querySelector('#second [data-workflow-trace]').hidden"), false, 'Clearing one trace must not affect the other canvas.');
  await evaluate("document.querySelector('#second [data-trace-direction=both]').focus()");
  await key('Enter', 'Enter', 13);
  assert.equal(await evaluate("document.querySelector('#second [data-trace-direction=both]').getAttribute('aria-pressed')"), 'true');
  const ring = await evaluate("(() => { const s=getComputedStyle(document.activeElement); return {style:s.outlineStyle, width:s.outlineWidth}; })()");
  assert.ok(ring.style !== 'none' && parseFloat(ring.width) >= 2, `Keyboard focus ring must be visible: ${JSON.stringify(ring)}`);
  const narrow = await evaluate(`(async () => {
    const host=document.querySelector('#second'); host.style.width='180px'; host.style.height='200px';
    const graph=window.secondTraceCanvas.getSnapshot(); const id='someextremelylongnonbreakingworkflowidentifierabcdef1234567890';
    window.secondTraceCanvas.setGraph({...graph,nodes:[...graph.nodes,{id,label:'Long',position:{x:0,y:0}}]}); window.secondTraceCanvas.trace(id,{direction:'both',depth:'all'});
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const canvas=host.querySelector('.graphkit-canvas'); const trace=host.querySelector('[data-workflow-trace]'); const scroll=trace.parentElement; const clear=trace.querySelector('[data-trace-clear]'); clear.focus();
    const a=canvas.getBoundingClientRect(), b=scroll.getBoundingClientRect(), c=clear.getBoundingClientRect();
    return {inside:b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom,clearVisible:c.top>=b.top&&c.bottom<=b.bottom,focused:document.activeElement===clear,scrolls:scroll.scrollHeight>scroll.clientHeight,canvasScrollLeft:canvas.scrollLeft};
  })()`);
  assert.deepEqual(narrow,{inside:true,clearVisible:true,focused:true,scrolls:true,canvasScrollLeft:0},'Trace must remain scrollable and keyboard-accessible in a narrow canvas.');
  await evaluate('window.firstTraceCanvas.destroy(); window.secondTraceCanvas.destroy()');
  console.log('Chromium trace-control regression passed: depth focus, All, clear, locale, keyboard focus and two canvases.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
