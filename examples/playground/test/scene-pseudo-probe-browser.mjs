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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-pseudo-probe-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/scene-pseudo-probe-fixture.ts')], outfile: join(root, 'test/scene-pseudo-probe-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/scene-pseudo-probe-fixture.css"></head><body style="margin:0;background:white"><main id="canvas" style="position:relative;width:200px;height:200px"></main><script type="module" src="/dist/scene-pseudo-probe-fixture.js"></script></body></html>');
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
  if (!target) throw new Error('Group fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.pseudoProbe)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Group fixture did not load.');
  const badStrings = await evaluate('window.badStringImportProbe()');
  for (const item of badStrings) { assert.equal(item.browserImport, true, `Chromium import after ${JSON.stringify(item.newline)}`); assert.equal(item.detected, true); assert.equal(item.rejected, true); assert.equal(item.escapedDetected, false); }
  const escapedQuote = await evaluate('window.escapedQuoteImportProbe()'); assert.deepEqual(escapedQuote, { browserImport: true, detected: true, rejected: true });
  const urlComments = await evaluate('window.urlCommentImportProbe()'); assert.deepEqual(urlComments, [true, true, true, false, true, false, false].map(value => ({ browserImport: value, detected: value })));
  const evidence = await evaluate('window.pseudoProbe()');
  console.log('Pseudo probe:', JSON.stringify(evidence));
  assert.deepEqual(evidence.requested, ['rgb(255, 0, 0)', 'rgb(255, 0, 0)']);
  assert.ok(evidence.exported.top > 20, `export red placeholder: ${evidence.exported.top}`);
  assert.equal(evidence.mutations, 0); assert.match(evidence.outsideError, /outside.*marker/i); assert.equal(evidence.insideError, ''); assert.equal(evidence.noMarker,true); assert.equal(evidence.aborted,true); assert.equal(evidence.remainingFrames,0); assert.ok(evidence.resources.includes('https://example.invalid/placeholder.cur'), `placeholder resources: ${evidence.resources}`);
  const overflow=await evaluate('window.pseudoProbeOverflow()'); assert.ok(overflow.bounds.width >= 400 + overflow.width, `marker bounds: ${JSON.stringify(overflow)}`); assert.ok(overflow.red > 5, `marker overflow pixels: ${overflow.red}`);
  const outside=await evaluate('window.outsideBoundsProbe()'); console.log('Outside bounds:',JSON.stringify(outside)); assert.match(outside.missing,/outside.*marker/i); assert.match(outside.invalid,/invalid.*marker.*bounds/i); assert.equal(outside.resolveCalled,true); assert.ok(outside.bounds.x <= -30); assert.ok(outside.red > 5); assert.equal(outside.clippedRed,0); assert.equal(outside.aborted,true); assert.equal(outside.frames,0);
  const clipped=await evaluate('window.clippedOutsideProbe()'); assert.ok(clipped.bounds.width >= 330); assert.ok(clipped.red > 5); assert.equal(clipped.differences,0); assert.equal(clipped.escaped,0); assert.match(clipped.positioned,/outside.*marker/i); assert.match(clipped.transformed,/outside.*marker/i); assert.equal(clipped.frames,0);
  const emptyCanvas=await evaluate('window.emptyCanvasProbe()'); assert.deepEqual(emptyCanvas.pixels,[[255,255,255,255],[255,255,255,255],[255,255,255,255],[0,0,0,255]]); assert.deepEqual(emptyCanvas.dimensions,[[0,0],[0,20],[20,0],[20,20]]);
  const integrated = await evaluate('window.pseudoProbeCanvas()'); assert.ok(integrated.red > 20, `canvas marker pixels: ${integrated.red}`); assert.ok(integrated.blue > 20, `canvas placeholder pixels: ${integrated.blue}`); assert.equal(integrated.mutations, 0); assert.equal(integrated.unchanged, true); assert.equal(integrated.resolved,true);
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
