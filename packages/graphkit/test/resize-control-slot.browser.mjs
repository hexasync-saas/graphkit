import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/resize-control-slot.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens} .class-only-handle{background:purple;border-radius:50%} .class-only-line{border-color:teal}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1000,900', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${process.env.MODE ?? ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  const fx = (name, ...args) => evaluate(`window.fixture.${name}(${args.map(a => JSON.stringify(a)).join(',')})`);
  const mouse = (type, x, y, buttons) => call('Input.dispatchMouseEvent', { type, x, y, buttons, button: 'left', clickCount: 1 });
  const drag = async (from, dx, dy) => { await mouse('mouseMoved', from.x, from.y, 0); await mouse('mousePressed', from.x, from.y, 1); for (let i = 1; i <= 3; i++) await mouse('mouseMoved', from.x + dx * i / 3, from.y + dy * i / 3, 1); await mouse('mouseReleased', from.x + dx, from.y + dy, 0); await new Promise(r => setTimeout(r, 30)); };
  // 1. Content renders in every control, the decoration stays visible under it, and hits pass to the control.
  let state = await fx('read');
  assert.equal(state.log.filter(e => e.startsWith('mount:')).length, 12);
  assert.ok(state.log.includes('mount:se:se:true') && state.log.includes('mount:line-n:n:true'));
  const dot = await fx('rect', '[data-resize-slot=se] .host-dot'); assert.ok(dot.width > 0 && dot.height > 0, 'host content visible');
  assert.deepEqual(await fx('decoration'), { className: 'corner-se', background: 'rgb(255, 0, 0)', visible: true }, 'positions decoration visible with a renderer');
  assert.match(await fx('hit', '[data-resize-slot=e] .host-dot'), /data-resize-handle="e"/, 'content passes the hit to its handle');
  // 2. Mouse drags through the four lines and a corner, starting on the host content.
  const cases = [['line-e', 30, 0, { width: 230, height: 120, x: 100, y: 100 }], ['line-w', -30, 0, { width: 230, height: 120, x: 70, y: 100 }], ['line-s', 0, 30, { width: 200, height: 150, x: 100, y: 100 }], ['line-n', 0, -30, { width: 200, height: 150, x: 100, y: 70 }], ['se', 30, 20, { width: 230, height: 140, x: 100, y: 100 }]];
  for (const [control, dx, dy, expected] of cases) {
    await fx('make'); const from = await fx('rect', `[data-resize-slot=${control}] .host-dot`);
    assert.match(await fx('hit', `[data-resize-slot=${control}] .host-dot`), control.startsWith('line') ? new RegExp(`data-resize-line="${control.slice(5)}"`) : /data-resize-handle="se"/, `${control} content hits its control`);
    await drag(from, dx, dy); const { width, height, x, y, log } = await fx('read');
    assert.deepEqual({ width, height, x, y }, expected, `mouse drag through ${control}`);
    assert.ok(log.includes(`update:${control}:${expected.width}x${expected.height}:true`), `${control} updated with the new size`);
  }
  // 3. Touch drag through the e handle content.
  await fx('make'); const touch = await fx('rect', '[data-resize-slot=e] .host-dot');
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touch.x, y: touch.y, id: 1 }] });
  for (let i = 1; i <= 3; i++) await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touch.x + 10 * i, y: touch.y, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await new Promise(r => setTimeout(r, 30));
  assert.equal((await fx('read')).width, 230, 'touch drag through the content resizes');
  // 4. Keyboard arrows on a handle with content; the accessible name is the one without a renderer.
  await fx('make', { renderer: false }); const plainLabel = await fx('label', 'e');
  await fx('make'); assert.equal(await fx('label', 'e'), plainLabel, 'aria-label unchanged by the renderer');
  assert.equal(await fx('focus', 'e'), 'e'); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  assert.equal((await fx('read')).width, 201, 'ArrowRight resizes by 1');
  // 5. RTL: controls stay physical; e still grows the right side.
  await fx('make', { dir: 'rtl' }); assert.ok((await fx('read')).log.includes('mount:e:e:true'));
  await drag(await fx('rect', '[data-resize-slot=line-e] .host-dot'), 30, 0); state = await fx('read'); assert.deepEqual([state.width, state.x], [230, 100], 'RTL drag on line-e');
  // 6. Zoom 2 with autoScale: the container follows the scaled control and a 30 px drag is 15 flow units.
  await fx('make', { zoom: 2, autoScale: true }); const button = await fx('rect', '[data-resize-handle=se]'); const slot = await fx('rect', '[data-resize-slot=se]');
  assert.deepEqual([slot.width, slot.height], [button.width, button.height], 'slot covers the scaled control');
  await drag(await fx('rect', '[data-resize-slot=se] .host-dot'), 30, 30); state = await fx('read'); assert.deepEqual([state.width, state.height], [215, 135], 'zoom 2 drag');
  // 7. Disabled controls stay mounted with enabled=false; toggling sends one update per changed control.
  await fx('make', { handles: ['n', 'ne', 'e', 'se', 's', 'sw', 'w'] }); state = await fx('read'); assert.ok(state.log.includes('mount:nw:nw:false'));
  await fx('setHandles', ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']); state = await fx('read');
  assert.deepEqual(state.log.filter(e => e.startsWith('update:')), ['update:nw:200x120:true'], 'only the toggled control updates');
  assert.ok((await fx('rect', '[data-resize-slot=nw] .host-dot')).width > 0, 'enabled control content visible');
  assert.equal(await fx('destroy'), 12, 'every control disposed on destroy');
  // 8. Replacing the default glyph through the documented data-resize-content hook; a failed control falls back to it.
  await fx('make', { css: '[data-resize-content] > [data-resize-glyph] { visibility: hidden }', fail: 'n' });
  assert.deepEqual(await fx('glyph', 'e'), { content: true, visibility: 'hidden', background: (await fx('glyph', 'e')).background }, 'hook hides the glyph');
  assert.equal((await fx('glyph', 'n')).content, false, 'a failed control loses the hook'); assert.equal((await fx('glyph', 'n')).visibility, 'visible', 'failed control shows the default glyph');
  await fx('make', { css: '[data-resize-content] > [data-resize-glyph] { background: transparent !important; border-color: transparent !important }' });
  assert.equal((await fx('glyph', 'e')).background, 'rgba(0, 0, 0, 0)', 'default square dropped');
  assert.deepEqual(await fx('decoration'), { className: 'corner-se', background: 'rgb(255, 0, 0)', visible: true }, 'positions decoration kept with the hook');
  // 9. Interactive content: a button that stops pointerdown gets its click and does not resize; elsewhere still resizes.
  await fx('make', { interactive: true }); const plainSe = await fx('label', 'se');
  for (const control of ['se', 'line-e']) {
    const act = await fx('rect', `[data-resize-slot=${control}] .act`); await mouse('mouseMoved', act.x, act.y, 0); await mouse('mousePressed', act.x, act.y, 1); await mouse('mouseReleased', act.x, act.y, 0); await new Promise(r => setTimeout(r, 30));
    state = await fx('read'); assert.ok(state.clicks.includes(control), `${control} content button receives its click: ${state.clicks}`); assert.deepEqual([state.width, state.height], [200, 120], `${control} click does not resize`);
  }
  await drag(await fx('rect', '[data-resize-slot=line-e] .host-dot'), 30, 0); assert.equal((await fx('read')).width, 230, 'drag elsewhere on the line still resizes');
  await fx('make', { interactive: true }); assert.equal(await fx('label', 'se'), plainSe, 'aria-label unchanged with interactive content');
  assert.equal(await fx('focus', 'e'), 'e'); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  assert.equal((await fx('read')).width, 201, 'keyboard resize with interactive content');
  await fx('make', { interactive: true }); const tapAct = await fx('rect', '[data-resize-slot=line-e] .act');
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapAct.x, y: tapAct.y, id: 2 }] }); await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await new Promise(r => setTimeout(r, 50));
  state = await fx('read'); assert.deepEqual([state.clicks, state.width], [['line-e'], 200], 'touch tap on content clicks it');
  const tDrag = await fx('rect', '[data-resize-slot=line-e] .host-dot');
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tDrag.x, y: tDrag.y, id: 3 }] });
  for (let i = 1; i <= 3; i++) await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tDrag.x + 10 * i, y: tDrag.y, id: 3 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await new Promise(r => setTimeout(r, 30));
  assert.equal((await fx('read')).width, 230, 'touch drag elsewhere on the control still resizes');
  console.log('Resize control slot: mouse lines and corner, touch, keyboard, RTL, zoom/autoScale, disabled, positions, glyph hook and interactive content verified.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
