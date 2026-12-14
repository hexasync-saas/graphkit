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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-help-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/help-browser-fixture.ts')], outfile: join(root, 'test/help-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/help-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/help-browser-fixture.js"></script></body></html>');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.helpTestCanvas && document.querySelector('[data-node-id=start]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Help fixture did not finish loading.');
  const key = async (name, code, keyCode, modifiers = 0) => { await call('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: keyCode, modifiers }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: keyCode, modifiers }); };
  await evaluate("document.querySelector('[data-node-id=start]').focus()");
  await key('?', 'Slash', 191, 8);
  assert.equal(await evaluate("document.querySelector('[data-workflow-shortcuts]').hidden"), false, 'Question mark must open the help dialog.');
  assert.equal(await evaluate("document.activeElement?.getAttribute('role')"), 'dialog', 'Opening help must focus the dialog.');
  const keyFor = label => evaluate(`(() => { const row = [...document.querySelectorAll('[data-workflow-shortcuts] dd')].find(element => element.textContent === ${JSON.stringify(label)}); return row?.previousElementSibling?.textContent; })()`);
  assert.equal(await keyFor('Next node'), 'j', 'Help must show the currently remapped shortcut.');
  await evaluate("window.helpTestCanvas.setKeymap({next:'k'})");
  assert.equal(await keyFor('Next node'), 'k', 'An open dialog must update after remapping.');
  await key('Tab', 'Tab', 9);
  assert.equal(await evaluate("document.activeElement?.matches('[data-workflow-shortcuts] button')"), true, 'Tab must reach the close control.');
  await key('Tab', 'Tab', 9);
  assert.equal(await evaluate("document.activeElement?.matches('[data-workflow-shortcuts] button')"), true, 'Tab must wrap inside the dialog.');
  await key('Tab', 'Tab', 9, 8);
  assert.equal(await evaluate("document.activeElement?.matches('[data-workflow-shortcuts] button')"), true, 'Shift+Tab must wrap inside the dialog.');
  await key('Escape', 'Escape', 27);
  assert.equal(await evaluate("document.querySelector('[data-workflow-shortcuts]').hidden"), true, 'Escape must close help.');
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'start', 'Escape must restore the initiating node focus.');
  console.log('Chromium help regression passed: question mark, live remapping, focus trap and Escape focus restoration.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
