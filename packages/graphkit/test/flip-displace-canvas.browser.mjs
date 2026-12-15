import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'flip-displace-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/flip-displace-canvas.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  const mode = process.env.MODE ?? 'top'; if (!['top', 'right', 'nested'].includes(mode)) throw Error('MODE must be top, right or nested.'); const controlled = !!process.env.CONTROLLED;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${mode === 'nested' ? 'nested&' : ''}${controlled ? 'controlled' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  await wait("document.querySelector('#result')?.textContent === 'ready'");
  await new Promise(r => setTimeout(r, 300));
  // The mount runs one auto relayout; then place the probe node where the grown frame will land.
  await wait("fixture.sample().outcomes.length > 0");
  const mounted = await evaluate('fixture.sample()');
  if (process.env.DUMP) console.log('mounted', JSON.stringify(mounted.bounds));
  for (const p of ({ top: [{ id: 'outside', x: 300, y: 20 }], right: [{ id: 'far', x: 40, y: 700 }, { id: 'outside', x: 370, y: 5 }], nested: [] })[mode]) await evaluate(`fixture.place(${JSON.stringify(p.id)}, ${p.x}, ${p.y})`);
  await new Promise(r => setTimeout(r, 300));
  const before = await evaluate('fixture.sample()'); const headerBefore = await evaluate('fixture.header()'); const outcomeCount = before.outcomes.length;
  await evaluate('fixture.flip()');
  const after = await wait(`(() => { const s = fixture.sample(); return s.expanded && s.outcomes.length > ${outcomeCount} && s.errors.length === 0 ? s : (s.errors.length ? s : null); })()`);
  await new Promise(r => setTimeout(r, 300));
  const settled = await evaluate('fixture.sample()');
  if (process.env.DUMP) console.log(JSON.stringify({ before, after, settled }, null, 1));
  assert.deepEqual(settled.errors, []); assert.ok(settled.outcomes.includes('committed') || settled.outcomes.length > 0, `outcomes ${settled.outcomes}`);
  // Oracle: workflow-canvas core/layout/displace.ts `push`, re-encoded from the source rule (not from vanilla output).
  // Smallest single-direction push clearing every settled box by `gap`; ties down, right, left, up.
  const firstClear = (start, intervals, forward) => { let at = start; if (forward) { intervals.sort((p, q) => p[0] - q[0]); for (const [lo, hi] of intervals) { if (lo >= at) break; if (hi > at) at = hi; } } else { intervals.sort((p, q) => q[1] - p[1]); for (const [lo, hi] of intervals) { if (hi <= at) break; if (lo < at) at = lo; } } return at; };
  const sourcePush = (box, settledBoxes, gap) => { const v = [], h = []; for (const s of settledBoxes) { if (box.x < s.x + s.width + gap && s.x < box.x + box.width + gap) v.push([s.y - gap - box.height, s.y + s.height + gap]); if (box.y < s.y + s.height + gap && s.y < box.y + box.height + gap) h.push([s.x - gap - box.width, s.x + s.width + gap]); } const c = [{ x: box.x, y: firstClear(box.y, v, true) }, { x: firstClear(box.x, h, true), y: box.y }, { x: firstClear(box.x, h, false), y: box.y }, { x: box.x, y: firstClear(box.y, v, false) }]; const d = p => Math.abs(p.x - box.x) + Math.abs(p.y - box.y); let best = c[0]; for (const p of c) if (d(p) < d(best)) best = p; return best; };
  const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  const near = (a, b, tol = 0.5) => Math.abs(a - b) <= tol;
  const GAP = 56; // canvas auto-relayout uses the layered adapter default nodeGap
  const anchor = mode === 'nested' ? 'root' : 'g'; const pushed = mode === 'nested' ? 'sib' : 'outside';
  const frame = settled.bounds[anchor], moved0 = before.bounds[pushed], far0 = before.bounds.far;
  // Rendered geometry agrees with committed geometry.
  for (const id of Object.keys(settled.bounds)) for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(settled.bounds[id][k], settled.dom[id][k], 1), `${id}.${k} rendered ${settled.dom[id][k]} vs bounds ${settled.bounds[id][k]}`);
  // Preconditions: the pushed node was clear of the pre-flip frame and is covered by the grown frame.
  assert.ok(!overlaps(before.bounds[anchor], moved0), 'fixture: outside node already covered before flip');
  assert.ok(overlaps(frame, moved0), `fixture: grown frame ${JSON.stringify(frame)} does not cover ${JSON.stringify(moved0)}`);
  // Anchor frame keeps its top-left (header anchor); far node untouched.
  const headerAfter = await evaluate('fixture.header()');
  assert.ok(near(headerAfter.x, headerBefore.x, 1) && near(headerAfter.y, headerBefore.y, 1), `flipped header moved ${JSON.stringify(headerBefore)} -> ${JSON.stringify(headerAfter)}`);
  assert.deepEqual(settled.bounds.far, far0);
  // Source frame rule (layout.ts): a frame whose children reach left of / above its content origin grows that way, and
  // a fixed frame shifts back by as much, so children keep their absolute positions. PADDING = vanilla groupPadding 16.
  const PADDING = 16; let sourceFrame = frame;
  if (mode === 'nested') { const inner = settled.bounds.inner; const left = Math.min(frame.x, inner.x - PADDING), right = Math.max(frame.x + frame.width, inner.x + inner.width + PADDING), bottom = Math.max(frame.y + frame.height, inner.y + inner.height + PADDING); sourceFrame = { x: left, y: frame.y, width: right - left, height: bottom - frame.y }; }
  const expected = sourcePush(moved0, [sourceFrame, far0], GAP);
  const got = settled.bounds[pushed];
  assert.ok(near(got.x, expected.x) && near(got.y, expected.y), `${pushed} at ${JSON.stringify({ x: got.x, y: got.y })}, source rule expects ${JSON.stringify(expected)} (frame ${JSON.stringify(sourceFrame)})`);
  assert.ok(!overlaps(got, frame), 'pushed node still overlaps the frame');
  console.log(`F25 ${mode}${controlled ? ' controlled' : ' managed'} push: frame ${JSON.stringify(frame)}; ${pushed} ${JSON.stringify({ x: moved0.x, y: moved0.y })} -> ${JSON.stringify({ x: got.x, y: got.y })} = source push ${JSON.stringify(expected)}`);
  if (mode === 'nested') {
    assert.ok(frame.height > before.bounds.root.height || frame.width > before.bounds.root.width, 'ancestor did not grow');
    for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(frame[k], sourceFrame[k]), `ancestor frame ${k}: rendered ${frame[k]}, source rule ${sourceFrame[k]} (inner ${JSON.stringify(settled.bounds.inner)} escapes root ${JSON.stringify(frame)})`);
  }
  console.log(`F25 ${mode}${controlled ? ' controlled' : ' managed'} done: frame ${JSON.stringify(frame)}; ${pushed} ${JSON.stringify({ x: moved0.x, y: moved0.y })} -> ${JSON.stringify({ x: got.x, y: got.y })} = source push ${JSON.stringify(expected)}`);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
