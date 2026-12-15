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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-overlay-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/controls-overlay-fixture.ts')], outfile: join(root, 'test/controls-overlay-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><body><button id="fallback">fallback</button><div id="viewport" style="position:relative;width:600px;height:400px"><div id="scene" style="position:absolute;inset:0;transform:translate(30px,20px) scale(2);transform-origin:0 0"><div id="background" style="position:absolute;left:0;top:0;width:400px;height:300px;background:#ddd"></div></div></div><script type="module" src="/dist/controls-overlay-fixture.js"></script></body></html>');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.overlayTest)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Overlay fixture did not load.');
  const point = async (x, y) => evaluate(`(() => { const r = document.querySelector('#scene').getBoundingClientRect(); return { x: r.left + ${x} * 2, y: r.top + ${y} * 2 }; })()`);
  const click = async ({x,y}) => { await call('Input.dispatchMouseEvent', {type:'mousePressed', x, y, button:'left', clickCount:1}); await call('Input.dispatchMouseEvent', {type:'mouseReleased', x, y, button:'left', clickCount:1}); };
  await click(await point(45, 35)); await click(await point(100, 80));
  assert.deepEqual(await evaluate('window.overlayTest.getClicks()'), {backgroundClicks:1, controlClicks:1}, 'Controls receive hits and transparent wrapper does not intercept background.');
  await evaluate("document.querySelector('#control').focus(); window.overlayTest.manager.update('node','control',{bounds:{x:80,y:50,width:100,height:80},zIndex:20})");
  assert.equal(await evaluate("document.activeElement === window.overlayTest.button"), true, 'Geometry update retains focus and identity.');
  await click(await point(85,55));
  assert.deepEqual(await evaluate('window.overlayTest.getClicks()'), {backgroundClicks:1, controlClicks:2}, 'Control moves in flow coordinates under scene transform.');
  await evaluate("window.overlayTest.button.focus(); window.overlayTest.manager.update('node','control',{bounds:{x:80,y:50,width:100,height:80},zIndex:20,visible:false})");
  assert.equal(await evaluate("document.activeElement.id"), 'fallback', 'Hiding focused control moves focus before detaching.');
  await click(await point(85,55));
  assert.deepEqual(await evaluate('window.overlayTest.getClicks()'), {backgroundClicks:2, controlClicks:2});
  await evaluate('window.overlayTest.manager.destroy()');
  console.log('Chromium overlay regression passed: transformed geometry, pointer hits, focus and hide.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
