import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
// Story 6.3 F27 (ledger L147): keyboard-only jump, overflow and trace end to end after integration.
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'kb-jump-trace-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/keyboard-jump-trace-overflow.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${process.env.TRACE ? `?trace=${process.env.TRACE}` : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async (expression, label) => { const end = Date.now() + 15000; while (Date.now() < end) { const v = await evaluate(expression); if (v) return v; await new Promise(r => setTimeout(r, 30)); } throw Error(`Timed out: ${label ?? expression}`); };
  const KEYS = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, ArrowDown: 40, ArrowUp: 38 };
  const press = async (key, modifiers = 0) => { const code = key === ' ' ? 'Space' : key; const vk = KEYS[key]; const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined; await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers }); await evaluate('window.fixture.frames()'); };
  const read = () => evaluate('window.fixture.read()');
  await wait('Boolean(window.fixture) && window.fixture.ready()', 'jump controls');
  const log = []; const step = async (name) => { const s = await read(); log.push({ name, s }); return s; };
  try {
    // 1. Keyboard focus on the overflow trigger, Enter opens the overflow list.
    assert.equal(await evaluate("window.fixture.focus('[data-jump-overflow]')"), true, 'overflow trigger is focusable');
    await press('Enter'); let s = await step('enter-trigger');
    assert.equal(s.expanded, 'true', 'Enter on the overflow trigger opens the list'); assert.equal(s.listHidden, false); assert.ok(s.listCount > 0);
    // 2. Escape closes it and returns focus to the trigger; Space reopens it.
    await press('Escape'); s = await step('escape');
    assert.equal(s.expanded, 'false'); assert.equal(s.listHidden, true); assert.equal(s.active?.overflow, true, 'Escape returns focus to the trigger');
    await press(' '); s = await step('space-trigger'); assert.equal(s.expanded, 'true', 'Space reopens the list');
    // 3. Tab moves into the list; Enter on an overflow item jumps and closes the list.
    await press('Tab'); s = await step('tab-into-list'); assert.ok(s.active?.jump, 'Tab reaches the first overflow item');
    const item = s.active.jump; const before = s.viewport;
    await press('Enter'); s = await step('enter-item');
    await wait(`(()=>{const v=window.fixture.read().viewport;return v.x!==${before.x}||v.y!==${before.y}||v.zoom!==${before.zoom}})()`, 'viewport moves after the keyboard jump');
    s = await step('after-jump');
    assert.equal(s.listHidden, true, 'activating an overflow item closes the list');
    // 4a. Space on a focused node selects without pinning a trace. Parity: source traces in `onNodeClick`
    // (workflow-canvas lifecycle.ts:801), and Vue Flow 1.48.2 NodeWrapper onKeyDown -> handleNodeClick only selects.
    assert.equal(await evaluate("window.fixture.focusNode('near')"), true, 'node Near is keyboard focusable');
    await press(' '); s = await step('space-node');
    assert.deepEqual(s.selected, ['near'], 'Space selects the focused node only');
    assert.equal(s.traceVisible, false, 'Space selection does not pin a trace (source parity)');
    // 4b. Arrow navigation traces like a click (source keys.ts:334): ArrowUp walks to the upstream node A.
    await press('ArrowUp'); s = await step('arrow-up');
    assert.deepEqual(s.selected, ['a'], 'ArrowUp selects the upstream node');
    assert.equal(s.traceVisible, true, 'keyboard navigation shows the trace bar'); assert.equal(s.traceId, 'a');
    assert.deepEqual(s.traced, ['a', 'near', 'target'], 'trace covers A and everything it reaches');
    // 5. Keyboard on the trace bar: Enter on the "in" direction narrows the trace to upstream (A has none).
    assert.equal(await evaluate("window.fixture.focus('[data-trace-direction=in]')"), true);
    await press('Enter'); s = await step('enter-out');
    assert.equal(s.traceIn, 'true', 'Enter presses the in direction'); assert.deepEqual(s.traced, ['a']);
    // 6. Enter on the clear button clears the pinned trace.
    assert.equal(await evaluate("window.fixture.focus('[data-trace-clear]')"), true);
    await press('Enter'); s = await step('enter-clear');
    assert.equal(s.traceVisible, false, 'Enter on clear hides the trace bar'); assert.deepEqual(s.traced, []);
    console.log(JSON.stringify({ item, final: s }));
  } catch (error) { for (const { name, s } of log) console.error(name, JSON.stringify(s)); throw error; }
  await evaluate('window.fixture.destroy()');
  console.log('F27 keyboard jump, overflow and trace pass end to end.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
