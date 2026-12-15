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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-key-press-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/key-press-browser-fixture.ts')], outfile: join(root, 'test/key-press-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/key-press-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/key-press-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/key-press.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Key press demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Key press fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.keyPressFixture && document.querySelector('#right'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Key press fixture did not finish loading.');
  const read = expression => evaluate(`window.keyPressFixture.${expression}`);
  const focus = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  const key = (type,key,code,modifiers=0) => call('Input.dispatchKeyEvent',{type,key,code,modifiers,windowsVirtualKeyCode:key==='a'?65:key==='z'?90:key===' '?32:17});
  await focus('#left'); await key('keyDown','Control','ControlLeft',2); await key('keyDown','a','KeyA',2);
  assert.equal(await read('first.get()'),true); assert.equal(await read('second.get()'),false);
  assert.deepEqual((await read('events')).map(e=>[e.instance,e.pressed,e.type]),[['first',true,'keydown']]);
  await key('keyUp','a','KeyA',2); await key('keyUp','Control','ControlLeft'); assert.equal(await read('first.get()'),false);
  await focus('#right'); await key('keyDown','Control','ControlLeft',2); await key('keyDown','a','KeyA',2);
  assert.equal(await read('first.get()'),false); assert.equal(await read('second.get()'),true);
  await focus('#edit'); assert.equal(await read('second.get()'),false);
  await key('keyUp','a','KeyA',2); await key('keyUp','Control','ControlLeft');
  await key('keyDown','a','KeyA'); assert.equal(await read('first.get()'),false); await key('keyUp','a','KeyA');
  await key('keyDown','Control','ControlLeft',2); await key('keyDown','a','KeyA',2); assert.equal(await read('first.get()'),true);
  assert.equal((await read('defaults')).at(-1).prevented,false); assert.equal(await evaluate("document.querySelector('#edit').selectionEnd-document.querySelector('#edit').selectionStart"),13); await key('keyUp','a','KeyA',2); await key('keyUp','Control','ControlLeft');
  await read('first.destroy()'); await read('second.destroy()');
  await evaluate(`window.keyPressFixture.opt=window.keyPressFixture.createOpt()`);
  await focus('#left'); await key('keyDown','z','KeyZ'); assert.equal(await read('opt.get()'),true); assert.equal((await read('defaults')).at(-1).prevented,true); await key('keyUp','z','KeyZ');
  await read("opt.setFilter('Control+a')"); await key('keyDown','Control','ControlLeft',2); await key('keyDown','a','KeyA',2);
  assert.equal(await read('opt.get()'),true); assert.equal((await read('defaults')).at(-1).prevented,false); await key('keyUp','a','KeyA',2); await key('keyUp','Control','ControlLeft');
  await read("opt.setFilter('space')"); await focus('#button'); await key('keyDown',' ','Space'); await key('keyUp',' ','Space');
  assert.equal((await read('defaults')).at(-1).prevented,false); assert.equal(await read('clicks'),1);
  await read('opt.destroy()'); const count=await read('events.length'); await focus('#left'); await key('keyDown',' ','Space'); await key('keyUp',' ','Space'); assert.equal(await read('events.length'),count);
  console.log('Chromium key press passed: scope, chords, editable, focus reset, opt-in cancellation, native button and disposal.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
