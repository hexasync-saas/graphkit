import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
// Story 6.3 F19: browser marker and label checks against the router's Route on an extended graph.
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'edge-marker-label-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/edge-marker-label.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async (expression, label) => { const end = Date.now() + 15000; while (Date.now() < end) { const v = await evaluate(expression); if (v) return v; await new Promise(r => setTimeout(r, 30)); } throw Error(`Timed out: ${label ?? expression}`); };
  const KEYS = { Enter: 13, Escape: 27, Tab: 9, ' ': 32, ArrowDown: 40, ArrowUp: 38 };
  const press = async (key, modifiers = 0) => { const code = key === ' ' ? 'Space' : key; const vk = KEYS[key]; const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : undefined; await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers }); await evaluate('window.fixture.frames()'); };
  const read = () => evaluate('window.fixture.read()');
  await wait('Boolean(window.fixture)', 'fixture');
  await evaluate('document.fonts.ready.then(()=>window.fixture.frames())');
  // Source workflow-canvas 1374069 `vue/floating-edge.ts:107-137`: viewBox -10 -10 20 20, markerWidth 18, strokeWidth
  // units, closed head polyline -5,-4 0,0 -5,4 with a 1-unit round stroke. Per unit of edge stroke width that is a tip
  // 0.45 beyond the path end, a 5.4 long and 8.1 wide head.
  const SOURCE_HEAD = { tipBeyondEnd: 0.45, length: 5.4, width: 8.1 };
  const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
  const parity = [];
  for (const zoom of [1, 0.5, 1.5]) {
    await evaluate(`window.fixture.zoom(${zoom})`); await evaluate('window.fixture.frames()');
    const rows = await evaluate('window.fixture.read()');
    for (const r of rows) {
      const at = `${r.id}@${zoom}`; assert.ok(!r.missing, `${at} missing ${JSON.stringify(r.missing)}`);
      assert.equal(r.d, r.routePath, `${at}: drawn path is the router's path`);
      near(r.start.x, r.routeSource.x, 0.01, `${at} start x`); near(r.start.y, r.routeSource.y, 0.01, `${at} start y`);
      near(r.end.x, r.routeTarget.x, 0.01, `${at} end x`); near(r.end.y, r.routeTarget.y, 0.01, `${at} end y`);
      assert.ok(r.markerEnd && !r.markerEnd.dangling && r.markerEnd.inDoc, `${at}: end marker resolves`);
      assert.equal(r.markerStart, null, `${at}: no start marker on a plain relation`);
      if (r.id === 'e23') { assert.match(r.dash, /^5(px)?,\s*4(px)?$/, `${at}: failure dash 5 4`); assert.notEqual(r.markerEnd.fill, rows[0].markerEnd.fill, `${at}: failure head takes the failure ink`); }
      else assert.equal(r.dash, 'none', `${at}: solid stroke`);
      if (r.label) {
        assert.equal(r.label.visible, true, `${at}: label visible`); assert.equal(r.label.bg?.contains, true, `${at}: label background covers the text`);
        // Vue Flow EdgeText centres the text box on (labelX, labelY); the 1-unit tolerance absorbs baseline rounding.
        near(r.label.center.x, r.routeLabel.x, 1, `${at} label x`); near(r.label.center.y, r.routeLabel.y, 1, `${at} label y`);
      }
      if (zoom === 1) parity.push({ id: r.id, head: r.markerEnd.head, width: r.width });
    }
  }
  console.log('F19 browser: DOM path, endpoints, labels, label backgrounds, dash and marker resolution match the Route at zoom 1/0.5/1.5.');
  // Default head geometry follows the Beehexa `flow.edge.marker` token ({space.200}) in graph units (owner ruling: styling
  // defaults follow beehexa.design tokens; capability follows Vue Flow). The token is resolved in the page, so a consumer
  // override of --bh-flow-edge-marker would move the expectation with it.
  const TOKEN_HEAD = await evaluate(`(() => { const probe = document.createElement('div'); probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--bh-flow-edge-marker)'; document.querySelector('.graphkit-canvas').append(probe); const width = probe.getBoundingClientRect().width; probe.remove(); return width; })()`);
  assert.ok(TOKEN_HEAD > 0, `flow.edge.marker token resolves (${TOKEN_HEAD})`);
  for (const p of parity) {
    near(p.head.length, TOKEN_HEAD, 0.05, `${p.id}: head length equals flow.edge.marker`);
    near(p.head.width, TOKEN_HEAD, 0.05, `${p.id}: head width equals flow.edge.marker`);
  }
  // NAMED DIVERGENCE (DEFAULT_HEAD_TOKEN_NOT_SOURCE): the source head (SOURCE_HEAD, per stroke unit: tip 0.45, 5.4 x 8.1)
  // is not the default; the token-derived head replaces it. Recorded, not asserted.
  console.log(`F19 default head ${parity[0]?.head.length.toFixed(2)} x ${parity[0]?.head.width.toFixed(2)} graph px = flow.edge.marker ${TOKEN_HEAD}; source head ${SOURCE_HEAD.length} x ${SOURCE_HEAD.width} per stroke unit is a named divergence (DEFAULT_HEAD_TOKEN_NOT_SOURCE).`);
  // Consumer override (styling overrides win): --bh-flow-edge-marker on the canvas sizes the default head. The 24px case and
  // 1.5rem under a 20px root font-size (30px) both differ from the 16px fallback, so they prove the token is resolved.
  for (const [value, rootFont, expected] of [['24px', '', 24], ['1.5rem', '20px', 30]]) {
    await evaluate(`document.documentElement.style.fontSize = ${JSON.stringify(rootFont)}; document.querySelector('.graphkit-canvas').style.setProperty('--bh-flow-edge-marker', ${JSON.stringify(value)})`);
    // No graph or viewport change: the canvas must pick up the token change on its own (ResizeObserver on the token probe).
    await evaluate('window.fixture.frames()'); await evaluate('window.fixture.frames()');
    for (const r of await evaluate('window.fixture.read()')) {
      near(r.markerEnd.head.length, expected, 0.05, `${r.id}: head length follows --bh-flow-edge-marker ${value}`);
      near(r.markerEnd.head.width, expected, 0.05, `${r.id}: head width follows --bh-flow-edge-marker ${value}`);
    }
    console.log(`F19 default head follows --bh-flow-edge-marker ${value} (root font ${rootFont || 'default'}) = ${expected}px.`);
  }
  await evaluate(`document.documentElement.style.fontSize = ''; document.querySelector('.graphkit-canvas').style.removeProperty('--bh-flow-edge-marker')`);
  await evaluate('window.fixture.destroy()');
  console.log('F19 browser default marker head geometry matches the flow.edge.marker token.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
