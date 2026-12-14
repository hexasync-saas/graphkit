import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'forced-selection-nested-')); let server, chrome, socket; const failures = [];
const check = (name, fn) => { try { fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(name); console.log(`FAIL ${name}\n  ${String(error.message).split('\n').slice(0, 12).join('\n  ')}`); } };
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/forced-selection-nested.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent', target: 'esnext' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host"></div><pre id="result"></pre><script>window.onerror=m=>document.body.dataset.error=String(m)</script><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v).slice(0, 2000))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
  { const end = Date.now() + 15000; while (await evaluate("document.querySelector('#result')?.textContent") !== 'ready') { if (Date.now() > end) throw Error('not ready: ' + await evaluate('document.body.dataset.error')); await sleep(30); } }
  const mouse = async (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const key = async (k, code, vk, modifiers = 0) => { const text = k.length === 1 ? k : undefined; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers }); };
  // F11 nested: forced-colors indicators and overlay keys belong to the inner canvas (vanilla canvas.ts:1099-1107 forced
  // styles, 2906-2914 overlay keydown). Source: Vue Flow NodesSelection arrow keys move selected nodes of its own flow.
  for (const controlled of [false, true]) for (const mode of ['light', 'open']) {
    const tag = `${controlled ? 'controlled' : 'managed'}/${mode}`;
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'none' }] });
    await evaluate(`window.fixture.init('${mode}', ${controlled})`); await sleep(150);
    const r = await evaluate('window.fixture.innerRoot()');
    const a = await evaluate("window.fixture.rect('inner','a')"), b = await evaluate("window.fixture.rect('inner','b')");
    // Box-select both inner nodes by dragging on the inner pane.
    const sx = r.x + 20, sy = r.y + 30, ex = b.x + b.w + 15, ey = b.y + b.h + 15;
    await mouse('mouseMoved', sx, sy); await mouse('mousePressed', sx, sy, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 8; i++) await mouse('mouseMoved', sx + (ex - sx) * i / 8, sy + (ey - sy) * i / 8, { button: 'left', buttons: 1 });
    await mouse('mouseReleased', ex, ey, { button: 'left', buttons: 0, clickCount: 1 }); await sleep(100);
    const before = await evaluate('window.fixture.read()');
    console.log(`  [${tag}] after box select`, JSON.stringify({ inner: before.inner, overlay: before.overlay, focused: before.overlayFocused, log: before.log }));
    check(`${tag}: box selection in the nested canvas creates its overlay`, () => {
      assert.deepEqual(before.inner.map(n => n.selected), [true, true]);
      assert.deepEqual(before.outer.map(n => n.selected), [false, false]);
      assert.equal(before.overlay, true);
    });
    await call('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    const forced = await evaluate('window.fixture.read()');
    console.log(`  [${tag}] forced`, JSON.stringify({ overlay: forced.overlayStyle, a: forced.a, frame: forced.frame }));
    check(`${tag}: forced colors keep inner selected outlines and overlay border; outer frame not marked selected`, () => {
      for (const n of [forced.a, forced.b]) { assert.equal(n.outlineStyle, 'solid'); assert.notEqual(n.outlineWidth, '0px'); }
      assert.equal(forced.overlayStyle.borderStyle, 'dashed'); assert.notEqual(forced.overlayStyle.borderWidth, '0px');
      assert.equal(forced.frame.outlineStyle, 'none');
    });
    if (!before.overlay) continue;
    if (!forced.overlayFocused) await evaluate('window.fixture.focusOverlay()');
    await evaluate("window.fixture.read().log.length"); 
    await key('ArrowRight', 'ArrowRight', 39); await sleep(50);
    await key('ArrowDown', 'ArrowDown', 40, 8); await sleep(50);
    const moved = await evaluate('window.fixture.read()');
    console.log(`  [${tag}] after keys`, JSON.stringify({ inner: moved.inner, outer: moved.outer, focused: moved.overlayFocused, log: moved.log }));
    check(`${tag}: overlay arrow keys move only the nested selection (+5 x, Shift +20 y)`, () => {
      assert.deepEqual(moved.inner.map(n => [n.x - before.inner.find(m => m.id === n.id).x, n.y - before.inner.find(m => m.id === n.id).y]), [[5, 20], [5, 20]]);
      assert.deepEqual(moved.outer, before.outer);
      assert.deepEqual(moved.outerViewport, before.outerViewport);
      assert.deepEqual(moved.innerViewport, before.innerViewport);
      assert.equal(moved.overlayFocused, true);
      assert.deepEqual(moved.log.filter(l => l.startsWith('outer:')), []);
    });
    const logLength = moved.log.length;
    await key('ContextMenu', 'ContextMenu', 93); await sleep(50);
    const ctx = await evaluate('window.fixture.read()');
    check(`${tag}: ContextMenu key on the nested overlay reports to the inner canvas only`, () => {
      assert.deepEqual(ctx.log.slice(logLength), ['inner:selectionContextMenu']);
    });
    check(`${tag}: forced colors still mark the moved nested selection`, () => { assert.equal(ctx.a.outlineStyle, 'solid'); assert.equal(ctx.overlayStyle.borderStyle, 'dashed'); });
  }
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'none' }] });
  await evaluate('window.fixture.destroy()');
  if (failures.length) { console.log(`${failures.length} failing: ${failures.join(', ')}`); process.exitCode = 1; } else console.log('All cases pass.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
