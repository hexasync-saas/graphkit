import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
// Story 6.3 F37 (ledger L248): multi-handle and nested layered layout in a browser, through the dock.
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'layout-mh-nested-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/layout-multihandle-nested.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${process.env.CONTROLLED === '1' ? 'controlled' : 'managed'}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async (expression, label) => { const end = Date.now() + 15000; while (Date.now() < end) { const v = await evaluate(expression); if (v) return v; await new Promise(r => setTimeout(r, 30)); } throw Error(`Timed out: ${label ?? expression}`); };
  const KEYS = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, ArrowDown: 40, ArrowUp: 38 };
  const press = async (key, modifiers = 0) => { const code = key === ' ' ? 'Space' : key; const vk = KEYS[key]; const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined; await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers }); await evaluate('window.fixture.frames()'); };
  const read = () => evaluate('window.fixture.read()');
  await call('Emulation.setDeviceMetricsOverride', { width: 1300, height: 900, deviceScaleFactor: 1, mobile: false });
  await wait('Boolean(window.fixture)', 'fixture'); await evaluate('document.fonts.ready.then(()=>window.fixture.frames())');
  const click = async ({ x, y }) => { await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }); };
  await click(await evaluate('window.fixture.point()'));
  await wait("window.fixture.sample().outcomes.length > 0", 'layout outcome');
  await evaluate('window.fixture.frames()');
  const s = await evaluate('window.fixture.sample()');
  try {
    assert.deepEqual(s.errors, [], 'no layout error'); assert.deepEqual(s.outcomes, ['committed'], 'the dock layout commits');
    assert.equal(s.controlled, process.env.CONTROLLED === '1', 'fixture mode'); if (s.controlled) assert.ok(s.proposals > 0, 'controlled: the layout reached the host as a proposal'); else assert.equal(s.proposals, 0);
    const N = s.nodes; const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
    const PARENTS = { a: null, t1: null, t2: null, t3: null, g: null, c1: 'g', c2: 'g', c3: 'g', g2: 'g', d1: 'g2', d2: 'g2' };
    for (const [id, n] of Object.entries(N)) {
      assert.equal(n.parent, PARENTS[id], `${id}: hierarchy unchanged by layout`);
      for (const k of ['x', 'y', 'width', 'height']) near(n.dom[k], n.bounds[k], 0.01, `${id}.${k}: rendered DOM box equals committed bounds`);
    }
    // Nested containment: each child inside its frame and below the frame's rendered header.
    for (const [id, parent] of Object.entries(PARENTS)) {
      if (!parent) continue; const c = N[id].bounds, p = N[parent].bounds;
      assert.ok(c.x >= p.x && c.x + c.width <= p.x + p.width && c.y + c.height <= p.y + p.height, `${id} inside ${parent}`);
      assert.ok(c.y >= N[parent].headerBottom - 0.01, `${id} below ${parent}'s header (${c.y} >= ${N[parent].headerBottom})`);
    }
    // No two siblings overlap, at every level.
    const ids = Object.keys(PARENTS);
    for (const i of ids) for (const j of ids) { if (i >= j || PARENTS[i] !== PARENTS[j]) continue; const a = N[i].bounds, b = N[j].bounds;
      assert.ok(!(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height), `${i} and ${j} overlap`); }
    // Layer order (direction down) inside both frames.
    for (const [from, to] of [['c1', 'c2'], ['c2', 'c3'], ['c1', 'g2'], ['d1', 'd2']]) assert.ok(N[to].bounds.y >= N[from].bounds.y + N[from].bounds.height, `${to} is a layer below ${from}`);
    // Multi-handle: targets follow handle order along the cross axis, not edge declaration order.
    assert.ok(N.t2.bounds.x < N.t3.bounds.x && N.t3.bounds.x < N.t1.bounds.x, `targets follow west/mid/east handles: t2 ${N.t2.bounds.x}, t3 ${N.t3.bounds.x}, t1 ${N.t1.bounds.x}`);
    // Each handle edge leaves from its own rendered handle.
    for (const [edge, handle] of [['east-t1', 'east'], ['mid-t3', 'mid'], ['west-t2', 'west']]) { const r = s.routes[edge].source, h = s.handleCenters[handle];
      assert.ok(Math.hypot(r.x - h.x, r.y - h.y) <= 5, `${edge} starts at handle ${handle}: ${JSON.stringify(r)} vs ${JSON.stringify(h)}`); }
  } catch (error) { console.error(JSON.stringify(s)); throw error; }
  await evaluate('window.fixture.destroy()');
  console.log(`F37 multi-handle and nested layered layout pass in Chromium (${s.controlled ? 'controlled' : 'managed'}, proposals ${s.proposals}).`);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
