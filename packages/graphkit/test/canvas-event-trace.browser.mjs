import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'canvas-event-trace-')); let server, chrome, socket; const failures = [];
const check = (name, fn) => { try { fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(name); console.log(`FAIL ${name}\n  ${String(error.message).split('\n').slice(0, 12).join('\n  ')}`); } };
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/canvas-event-trace.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent', target: 'esnext' });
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
  for (const controlled of [false, true]) {
    const tag = controlled ? 'controlled' : 'managed';
    await evaluate(`window.fixture.init(${controlled})`); await sleep(120);
    const pane = await evaluate("window.fixture.point('pane')"), a = await evaluate("window.fixture.point('a')");
    const click = async (p) => { await mouse('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', p.x, p.y, { button: 'left', buttons: 0, clickCount: 1 }); };
    await mouse('mouseMoved', 2, 990); await evaluate("window.fixture.mark('enter')");
    await mouse('mouseMoved', pane.x, pane.y); await mouse('mouseMoved', a.x, a.y);
    await evaluate("window.fixture.mark('clickNode')"); await click(a);
    await mouse('mouseMoved', pane.x, pane.y); await evaluate("window.fixture.mark('clickPane')"); await click(pane);
    await evaluate("window.fixture.mark('wheel')"); await mouse('mouseWheel', pane.x, pane.y, { deltaX: 0, deltaY: -100 }); await sleep(400);
    await evaluate("window.fixture.mark('key');window.fixture.focusRoot()"); await key('=', 'Equal', 187); await sleep(400);
    await evaluate('window.fixture.hostViewport()'); await sleep(100);
    await evaluate("window.fixture.mark('hostSelect');window.fixture.hostSelect()"); await sleep(50);
    await evaluate("window.fixture.mark('leave')"); await mouse('mouseMoved', 2, 990); await sleep(50);
    const trace = await evaluate('window.fixture.read()');
    console.log(`  [${tag}] trace:\n    ${trace.join('\n    ')}`);
    const seg = name => { const i = trace.indexOf(`--${name}`); const j = trace.findIndex((t, k) => k > i && t.startsWith('--')); return trace.slice(i + 1, j < 0 ? undefined : j); };
    const before = (list, x, y) => { const i = list.findIndex(t => t.startsWith(x)), j = list.findIndex(t => t.startsWith(y)); assert.ok(i >= 0, `missing ${x} in ${list}`); assert.ok(j >= 0, `missing ${y} in ${list}`); assert.ok(i < j, `${x} must precede ${y}: ${list.join(', ')}`); };
    // Source rules: Vue Flow 1.48.2 vue-flow-core.mjs:9669-9682 (node select before emit.click), 8258-8265 (paneClick
    // before removeSelectedElements), 8275-8277 pane onWheel bubbles before the d3-zoom listener on the ancestor.
    check(`${tag}: pointer enter order pane -> node`, () => before(seg('enter'), 'paneMouseEnter:pointer', 'nodeMouseEnter:pointer'));
    check(`${tag}: node click selects before nodeClick`, () => before(seg('clickNode'), 'selectionChange:a', 'nodeClick:pointer'));
    check(`${tag}: paneClick before the selection is cleared`, () => before(seg('clickPane'), 'paneClick:pointer', 'selectionChange:null'));
    check(`${tag}: wheel paneScroll precedes viewport start; start/change/end ordered in one session`, () => {
      const w = seg('wheel'); before(w, 'paneScroll:wheel', 'viewport.start');
      const v = w.filter(t => t.startsWith('viewport.')); assert.ok(v[0].startsWith('viewport.start') && v.at(-1).startsWith('viewport.end'), v.join(', '));
      assert.equal(new Set(v.map(t => t.split('#')[1].split(':')[0])).size, 1); assert.ok(v.every(t => t.endsWith(':wheel')));
    });
    // Source keys.ts zoomIn runs flow.zoomIn(), a programmatic d3-zoom transition whose sourceEvent is null, so the
    // source also reports no native event for a keyboard zoom; only one session and no pointer events are asserted.
    check(`${tag}: keyboard zoom is one viewport session, no pointer events`, () => {
      const k = seg('key'); const v = k.filter(t => t.startsWith('viewport.'));
      assert.ok(v.length >= 2 && v[0].startsWith('viewport.start') && v.at(-1).startsWith('viewport.end'), k.join(', '));
      assert.equal(new Set(v.map(t => t.split('#')[1].split(':')[0])).size, 1); assert.ok(v.every(t => !t.endsWith(':pointer') && !t.endsWith(':wheel')), v.join(', ')); assert.ok(!k.some(t => /^(node|pane|edge)/.test(t)));
    });
    check(`${tag}: host setViewport is host-origin with no pointer events`, () => {
      const h = seg('host'); assert.ok(h.includes('viewportChange'), h.join(', '));
      assert.ok(h.filter(t => t.startsWith('viewport.')).every(t => t.endsWith(':host')), h.join(', ')); assert.ok(!h.some(t => /^(node|pane|edge)/.test(t)));
    });
    check(`${tag}: host selection does not emit pointer events`, () => assert.ok(!seg('hostSelect').some(t => /^(node|pane|edge)/.test(t))));
    check(`${tag}: pointer leaving the canvas emits paneMouseLeave`, () => assert.ok(seg('leave').some(t => t === 'paneMouseLeave:pointer')));
  }
  if (failures.length) { console.log(`${failures.length} failing: ${failures.join(', ')}`); process.exitCode = 1; } else console.log('All cases pass.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
