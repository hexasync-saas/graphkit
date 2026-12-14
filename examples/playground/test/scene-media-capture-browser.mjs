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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-default-edge-png-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/scene-media-capture-fixture.ts')], outfile: join(root, 'test/scene-media-capture-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/scene-media-capture-fixture.css"><style>body{margin:0} #canvas{margin:73px 0 0 91px;width:700px;height:400px}</style></head><body><main id="canvas"></main><script type="module" src="/dist/scene-media-capture-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'none'" }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Scene media capture demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Scene media capture fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.sceneMediaCapture)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Scene media capture fixture did not finish loading.');
  const read = expression => evaluate(`window.sceneMediaCapture.${expression}`);
  const evidence = await read('verify()');
  for (const color of ['red', 'cyan', 'green', 'blue', 'magenta']) assert.ok(evidence.counts[color] > 500, `${color} pixels: ${evidence.counts[color]}`);
  assert.deepEqual(evidence.resolvedImages.sort(), ['https://example.invalid/capture.png', 'https://example.invalid/pseudo.png']);
  assert.deepEqual(evidence.resolvedMedia.sort(), ['iframe', 'video']);
  assert.ok(evidence.counts.yellow > 0, `Pseudo content image must be visible: ${JSON.stringify(evidence)}`);
  assert.equal(evidence.mutations, 0); assert.equal(evidence.unchanged, true); assert.equal(evidence.iframeCount, 1);
  const integrated = await read('verifyCanvas()');
  for (const color of ['red', 'cyan', 'green', 'blue', 'magenta']) assert.ok(integrated.counts[color] > 500, `canvas ${color} pixels: ${integrated.counts[color]}`);
  assert.deepEqual(integrated.images.sort(), ['https://example.invalid/capture.png', 'https://example.invalid/pseudo.png']); assert.deepEqual(integrated.media.sort(), ['iframe', 'video']);
  assert.ok(integrated.counts.yellow > 0, 'Canvas pseudo content image must be visible.');
  assert.equal(integrated.mutations, 0); assert.equal(integrated.unchanged, true); assert.equal(integrated.frames, 1);
  const forms = await read('verifyForms()'); assert.ok(forms.changed > 0, 'Current form input must affect exported pixels.'); assert.equal(forms.current, 'iiiiiiii');
  console.log(`Chromium scene media capture: ${JSON.stringify(evidence.counts)}`);
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
