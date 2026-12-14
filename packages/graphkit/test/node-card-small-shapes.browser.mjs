import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-shortcuts-radius-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/node-card-small-shapes.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${process.env.WIDE ? 'wide&' : ''}${process.env.CUSTOM ? 'custom&' : ''}${process.env.STYLED ? 'styled&' : ''}${process.env.NO_HEIGHT ? 'without-height&' : ''}${process.env.SHEET ? 'sheet&' : ''}${process.env.NO_TYPED ? 'no-typed' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2 = Date.now()+10000;
  while (!await evaluate('Boolean(window.fixture)')) { if(Date.now()>deadline2) throw Error('not ready'); await new Promise(r=>setTimeout(r,30)); }
  let results; const deadline3 = Date.now() + 10000;
  do { await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))'); results = await evaluate('window.fixture.read()'); } while (results.some(item => !item.status || item.status === 'unresolved') && Date.now() < deadline3);
  for (const item of results) {
    // Source parity: a border-box card cannot render below its padding and border (Vue Flow does the same),
    // so a fixed box is never shrunk below that floor; above it the declared size is exact.
    assert.ok(item.w >= item.width && item.h >= item.height, `${item.id} is not smaller than declared`);
    if (item.width === 60) { assert.equal(item.w, 60, `${item.id} keeps its fixed width`); assert.equal(item.h, 48, `${item.id} keeps its fixed height`); }
    if (item.id.startsWith('rect')) assert.equal(item.outline, undefined); else { assert.ok(Math.abs(item.outline.w - item.w) < 0.01 && Math.abs(item.outline.h - item.h) < 0.01, `${item.id} outline matches its rendered box: ${JSON.stringify(item)}`); }
    assert.equal(item.title, item.expectedTitle, `${item.id} keeps the full title text`); assert.ok(item.label.startsWith(item.expectedTitle), `${item.id} keeps an accessible name`);
    // Each case has a single correct status; content that fits must not be reported as overflow and vice versa.
    const expected = item.id.endsWith('-fit') ? 'fits' : 'overflow';
    assert.equal(item.status, expected, `${item.id} reports ${expected}: ${JSON.stringify(item)}`);
    // The long-title case genuinely exceeds the 48 px box (measured content is taller than the card).
    if (item.id.endsWith('-long')) assert.ok(item.contentBounds.height > item.height, `${item.id} content is taller than the card: ${JSON.stringify(item.contentBounds)}`);
    if (item.id.endsWith('-fit')) assert.ok(item.contentBounds.y >= 0 && item.contentBounds.y + item.contentBounds.height <= item.height && item.contentBounds.x >= 0 && item.contentBounds.x + item.contentBounds.width <= item.width, `${item.id} content is within the card: ${JSON.stringify(item.contentBounds)}`);
  }
  console.log(JSON.stringify(results.map(({ id, w, h, status }) => [id, w, h, status])));
  console.log('Fixed small cards of every shape keep geometry and report fits/overflow per case.'); await evaluate('window.fixture.destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
