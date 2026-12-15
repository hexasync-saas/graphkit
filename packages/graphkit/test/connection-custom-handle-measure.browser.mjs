// F12: custom handle measured after resize; strict/loose validation via trusted drags. MODE=strict|loose
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const NAME = 'connection-custom-handle-measure';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), `${NAME}-`)); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve(`packages/graphkit/test/${NAME}.browser.fixture.ts`)], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html data-mode="${process.env.MODE ?? ''}"><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:900px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r, j) => { socket.addEventListener('open', r, { once: true }); socket.addEventListener('error', j, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((r, j) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) j(Error(JSON.stringify(v))); else r(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  await call('Emulation.setDeviceMetricsOverride', { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
  const end = Date.now() + 10000; while (!(await evaluate('Boolean(window.probe?.ready)'))) { if (Date.now() > end) throw Error('fixture not ready'); await new Promise(r => setTimeout(r, 30)); }
  const mode = await evaluate('window.probe.mode'); await evaluate('window.probe.settle()');
  const near = (a, b, eps = 0.51) => Math.abs(a - b) <= eps;
  const same = ({ internal, dom }) => !!internal && near(internal.x, dom.x) && near(internal.y, dom.y) && near(internal.width, dom.width) && near(internal.height, dom.height);
  const m0 = await evaluate("window.probe.measure('a','out')"); assert.ok(same(m0), `initial measure ${JSON.stringify(m0)}`); assert.ok(m0.internal.width < 10);
  // Resize after mount with no updateNodeInternals call: bounds must follow the host element.
  await evaluate('window.probe.grow(30)'); const m1 = await evaluate("window.probe.measure('a','out')");
  assert.ok(same(m1) && m1.internal.width > 25, `auto re-measure after host resize ${JSON.stringify(m1)}`);
  await evaluate('window.probe.grow(44, 1.3)'); const m2 = await evaluate("window.probe.measure('a','out')");
  assert.ok(same(m2) && m2.internal.width > 40, `re-measure at zoom 1.3 ${JSON.stringify(m2)}`);
  const drag = async (from, to) => {
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 12; i++) await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12, button: 'left', buttons: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', buttons: 0, clickCount: 1 });
    await new Promise(r => setTimeout(r, 80));
  };
  const from = await evaluate('window.probe.growPoint()');
  // 1. Gesture starting in the grown region (outside the original 6x6 box) connects to a target handle.
  await drag(from, await evaluate("window.probe.center('b','in')"));
  assert.deepEqual(await evaluate('window.probe.edges()'), ['a:out->b:in'], 'drag from grown region to target');
  assert.equal(await evaluate('window.probe.active()'), false);
  // 2. Source-to-source: strict rejects, loose accepts.
  await drag(await evaluate('window.probe.growPoint()'), await evaluate("window.probe.center('b','bsrc')"));
  const afterSource = await evaluate('window.probe.edges()');
  if (mode === 'loose') assert.deepEqual(afterSource, ['a:out->b:in', 'a:out->b:bsrc'], 'loose accepts source handle');
  else assert.deepEqual(afterSource, ['a:out->b:in'], 'strict rejects source handle');
  // 3. The dragged (start) handle's validate rejects target c in both modes.
  await drag(await evaluate('window.probe.growPoint()'), await evaluate("window.probe.center('c','cin')"));
  assert.deepEqual(await evaluate('window.probe.edges()'), afterSource, 'start handle validate rejects');
  // 4. A target handle's own validate is not consulted for a pointer drag (source parity).
  await drag(await evaluate('window.probe.growPoint()'), await evaluate("window.probe.center('d','din')"));
  assert.deepEqual(await evaluate('window.probe.edges()'), [...afterSource, 'a:out->d:din'], 'target-side validate ignored on pointer drag');
  assert.equal(await evaluate('window.probe.active()'), false);
  console.log(JSON.stringify({ mode, m0, m1, m2, edges: afterSource }));
  await evaluate('window.probe.destroy()');
  console.log(`${NAME}: pass`);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
