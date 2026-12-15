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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-find-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'demo/find-parity.ts')], outfile: join(root, 'demo/find-parity.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', await readFile(join(root, 'demo/find-parity.html')));
  server = createServer((request, response) => { const path = request.url === '/find-parity.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Find parity demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Find fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.findParityCanvas && document.querySelector('[data-node-id=start]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Find fixture did not finish loading.');
  const narrow = await evaluate(`(async () => {
    const host = document.querySelector('#canvas'); const previousWidth = host.style.width;
    host.style.width = '180px'; window.findParityCanvas.setFindOpen(true);
    await new Promise(resolve => requestAnimationFrame(resolve));
    const root = host.querySelector('.graphkit-canvas'); const find = host.querySelector('[data-workflow-find]'); const input = find.querySelector('input');
    const bounds = root.getBoundingClientRect(); const panel = find.getBoundingClientRect();
    const before=window.findParityCanvas.getViewport(); const wheel=new WheelEvent('wheel',{deltaY:30,bubbles:true,cancelable:true});find.querySelector('[role=listbox]').dispatchEvent(wheel);const after=window.findParityCanvas.getViewport();
    const result = { inside: panel.left >= bounds.left && panel.right <= bounds.right, scrollLeft: root.scrollLeft, focused: document.activeElement === input, wheelNative: !wheel.defaultPrevented, viewportUnchanged: JSON.stringify(before) === JSON.stringify(after) };
    window.findParityCanvas.setFindOpen(false); host.style.width = previousWidth; return result;
  })()`);
  assert.deepEqual(narrow, { inside: true, scrollLeft: 0, focused: true, wheelNative:true, viewportUnchanged:true }, 'Find must fit a narrow canvas, keep focus, and leave list wheel input to the browser.');
  const key = async (name, code, windowsVirtualKeyCode) => { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode }); };
  await evaluate("document.querySelector('[data-node-id=start]').focus()");
  const before = await evaluate('({ viewport: window.findParityCanvas.getViewport(), selected: window.findParityCanvas.getSelectedNodes().map(node => node.id) })');
  await key('/', 'Slash', 191);
  assert.equal(await evaluate("document.activeElement?.matches('[data-workflow-find] input')"), true, 'Slash must open find and focus its input.');
  await call('Input.insertText', { text: 'alpha' });
  assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-workflow-find] [role=option]')].map(row => row.textContent)"), ['Alpha first', 'Alpha second', 'Alpha review'], 'ID prefix matches must precede label-only matches.');
  await key('ArrowDown', 'ArrowDown', 40);
  assert.equal(await evaluate("document.querySelector('[data-node-id=alpha-two]').dataset.previewed"), 'true');
  assert.deepEqual(await evaluate('({ viewport: window.findParityCanvas.getViewport(), selected: window.findParityCanvas.getSelectedNodes().map(node => node.id) })'), before, 'Preview must not select or move the viewport.');
  await key('Enter', 'Enter', 13);
  assert.equal(await evaluate("document.querySelector('[data-workflow-find]').hidden"), true);
  assert.deepEqual(await evaluate('window.findParityCanvas.getSelectedNodes().map(node => node.id)'), ['alpha-two']);
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'alpha-two');
  assert.notDeepEqual(await evaluate('window.findParityCanvas.getViewport()'), before.viewport, 'Picking a result must center the node.');
  await evaluate("document.querySelector('button[aria-label=Back]').click()");
  assert.deepEqual(await evaluate('window.findParityCanvas.getViewport()'), before.viewport, 'Back must restore the viewport from before selection.');
  await key('/', 'Slash', 191); await key('Escape', 'Escape', 27);
  assert.equal(await evaluate("document.querySelector('[data-workflow-find]').hidden"), true);
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'alpha-two', 'Escape must restore focus.');
  await key('/', 'Slash', 191);
  await evaluate("document.querySelector('#locale').click()");
  assert.equal(await evaluate("document.querySelector('[data-workflow-find] label').textContent"), 'Tìm bước');
  await call('Input.insertText', { text: 'no-such-step' });
  assert.equal(await evaluate("document.querySelector('[data-workflow-find] [role=status]').textContent"), 'Không có kết quả');
  await key('Escape', 'Escape', 27);
  assert.equal(await evaluate("document.querySelector('[data-workflow-find]').hidden"), true);
  console.log('Chromium find regression passed: slash, ranked search, preview, selection, viewport history, Escape, and live locale.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
