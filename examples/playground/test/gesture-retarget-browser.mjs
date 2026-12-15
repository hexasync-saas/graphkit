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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-gesture-retarget-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/gesture-retarget-browser-fixture.ts')], outfile: join(root, 'test/gesture-retarget-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/gesture-retarget-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/gesture-retarget-browser-fixture.js"></script></body></html>');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.gestureRetargetCanvas)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Trace fixture did not load.');
  await call('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
  await evaluate(`window.seenClicks=[]; document.addEventListener('click', event => window.seenClicks.push({target: event.target.dataset.nodeId ?? event.target.dataset.resizeHandle ?? event.target.dataset.groupToggle ?? event.target.className, pointerId:event.pointerId, detail:event.detail, trusted:event.isTrusted}), true)`);
  const point = async selector => evaluate(`(() => {const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  const dispatch = (type, p, other={}) => call('Input.dispatchMouseEvent', { type, ...p, ...other });
  await evaluate(`window.originalTimeout=window.setTimeout; window.heldTimers=[]; window.setTimeout=(callback,delay,...args)=>delay===0?(window.heldTimers.push(()=>callback(...args)),2147483639):window.originalTimeout(callback,delay,...args)`);
  const node = await point('[data-node-id="a"]');
  await dispatch('mouseMoved', node); await dispatch('mousePressed', node, {button:'left',clickCount:1});
  await dispatch('mouseMoved', {x:node.x+90,y:node.y+50}, {button:'left',buttons:1}); await dispatch('mouseReleased', {x:node.x+90,y:node.y+50}, {button:'left',clickCount:1});
  assert.deepEqual(await evaluate(`window.gestureRetargetCanvas.getSelectedNodes().map(n => n.id)`), ['a']);
  const handle = await point('[data-resize-handle="e"]');
  await dispatch('mouseMoved', handle); await dispatch('mousePressed', handle, {button:'left',clickCount:1});
  await dispatch('mouseMoved', {x:handle.x+35,y:handle.y}, {button:'left',buttons:1}); await dispatch('mouseReleased', {x:handle.x+35,y:handle.y}, {button:'left',clickCount:1});
  assert.deepEqual(await evaluate(`window.gestureRetargetCanvas.getSelectedNodes().map(n => n.id)`), ['a']);
  await evaluate(`document.querySelector('[data-group-toggle="g"]').focus()`);
  await call('Input.dispatchKeyEvent', {type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32}); await call('Input.dispatchKeyEvent', {type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32});
  assert.equal(await evaluate('window.groupToggles'), 1);
  assert.ok(await evaluate('window.heldTimers.length >= 2'));
  assert.equal(await evaluate(`document.elementFromPoint(700,300)?.matches('.graphkit-canvas, [data-workflow-scene]')`), true);
  await dispatch('mouseMoved',{x:700,y:300}); await dispatch('mousePressed',{x:700,y:300},{button:'left',clickCount:1}); await dispatch('mouseReleased',{x:700,y:300},{button:'left',clickCount:1});
  assert.deepEqual(await evaluate(`window.gestureRetargetCanvas.getSelectedNodes().map(n => n.id)`), []);
  const clicks=await evaluate('window.seenClicks'); assert.ok(clicks.every(click => click.trusted)); assert.ok(clicks.some(click => click.pointerId === -1 && click.detail === 0));
  console.log('trusted clicks', JSON.stringify(clicks));
  await evaluate(`window.setTimeout=window.originalTimeout; window.heldTimers.forEach(callback=>callback())`);
  await evaluate('window.gestureRetargetCanvas.destroy()'); console.log('Chromium retarget: drag, resize and keyboard group toggle passed.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
