import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'nested-layout-visibility-')); let server, chrome, socket; const failures = [];
const check = (name, fn) => { try { fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(name); console.log(`FAIL ${name}\n  ${String(error.message).split('\n').slice(0, 12).join('\n  ')}`); } };
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/nested-layout-visibility.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent', target: 'esnext' });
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
  // F01: source rule workflow-canvas/src/vue/navigation.ts:107-124,410-416 (a pending fit waits while hidden or sizeless and
  // applies once shown); Vue Flow 1.48.2 never moves the viewport on its own resize, so hide/reveal keeps the transform.
  for (const controlled of [false, true]) {
    const mode = controlled ? 'controlled' : 'managed';
    for (const method of ['display', 'hidden', 'content-visibility']) {
      await evaluate('window.fixture.reset()');
      const ref = await evaluate(`window.fixture.reference(${controlled})`);
      const r = await evaluate(`window.fixture.mountHidden(${JSON.stringify(method)}, ${controlled})`);
      console.log(`  [${mode}/${method}] mount-hidden reveal`, JSON.stringify({ ref: ref.viewport, shown: r.shown.viewport, hiddenLog: r.hidden.log, log: r.log, errors: r.errors }));
      check(`${mode} ${method}: mounted hidden, fit applies after reveal`, () => {
        assert.equal(r.shown.visible, true);
        assert.deepEqual(r.shown.pane, ref.pane);
        assert.ok(Math.abs(r.shown.viewport.zoom - ref.viewport.zoom) < 1e-3 && Math.abs(r.shown.viewport.x - ref.viewport.x) < 0.5 && Math.abs(r.shown.viewport.y - ref.viewport.y) < 0.5, `viewport ${JSON.stringify(r.shown.viewport)} vs reference ${JSON.stringify(ref.viewport)}`);
      });
      check(`${mode} ${method}: mounted hidden, relayout after reveal matches a visible mount`, () => {
        for (const id of ['a', 'b']) for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(r.shown[id][k] - ref[id][k]) < 1, `${id}.${k} ${r.shown[id][k]} vs ${ref[id][k]}`);
        assert.ok(r.shown.edge && ref.edge); for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(r.shown.edge[k] - ref.edge[k]) < 1, `edge.${k} ${r.shown.edge[k]} vs ${ref.edge[k]}`);
        assert.deepEqual(r.errors, []);
      });
      await evaluate('window.fixture.reset()');
      const ref500 = await evaluate(`window.fixture.reference(${controlled}, 500)`);
      const hr = await evaluate(`window.fixture.mountHiddenResize(${JSON.stringify(method)}, ${controlled})`);
      console.log(`  [${mode}/${method}] mount-hidden + resize before reveal`, JSON.stringify({ ref: ref500.viewport, shown: hr.shown.viewport, log: hr.log }));
      check(`${mode} ${method}: mounted hidden and resized while hidden, fit uses the size at reveal`, () => {
        assert.equal(hr.shown.pane.w, 500);
        assert.ok(Math.abs(hr.shown.viewport.zoom - ref500.viewport.zoom) < 1e-3 && Math.abs(hr.shown.viewport.x - ref500.viewport.x) < 0.5 && Math.abs(hr.shown.viewport.y - ref500.viewport.y) < 0.5, `viewport ${JSON.stringify(hr.shown.viewport)} vs reference ${JSON.stringify(ref500.viewport)}`);
      });
      for (const resize of [false, true]) {
        await evaluate('window.fixture.reset()');
        const t = await evaluate(`window.fixture.toggle(${JSON.stringify(method)}, ${controlled}, ${resize})`);
        console.log(`  [${mode}/${method}/resize=${resize}] toggle`, JSON.stringify({ before: t.before.viewport, hidden: t.whileHidden, after: t.after.viewport, pane: t.after.pane, log: t.log, errors: t.errors }));
        check(`${mode} ${method}${resize ? ' + resize while hidden' : ''}: hide/reveal keeps viewport and relayouts`, () => {
          assert.equal(t.whileHidden.visible, false);
          assert.deepEqual(t.whileHidden.viewport, { x: 13, y: 17, zoom: 0.75 });
          assert.deepEqual(t.after.viewport, t.before.viewport);
          assert.deepEqual(t.log.filter(l => l.includes('viewportChange')), []);
          assert.equal(t.after.pane.w, resize ? 500 : 640);
          for (const id of ['a', 'b']) for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(t.after[id][k] - t.before[id][k]) < 1, `${id}.${k}`);
          assert.ok(t.after.edge); for (const k of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(t.after.edge[k] - t.before.edge[k]) < 1, `edge.${k}`);
          assert.deepEqual(t.errors, [], 'no VISIBLE_VIEWPORT_ZERO_SIZE while hidden');
        });
      }
    }
  }
  if (failures.length) { console.log(`${failures.length} failing: ${failures.join(', ')}`); process.exitCode = 1; } else console.log('All cases pass.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
