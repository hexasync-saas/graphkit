import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-drop-hit-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/node-drop-viewbox-clip.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?shape=${process.env.WORKFLOW_VIEWBOX_SHAPE ?? 'straight'}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await call('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false});
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const clips = ['circle(60px at 250px 120px) view-box', 'ellipse(60px 30px at 250px 120px) view-box', 'polygon(190px 60px, 310px 60px, 310px 180px, 190px 180px) view-box', 'inset(0 490px 0 0) view-box', 'circle(25% at 30% 20%) view-box'];
  const shapeName = process.env.WORKFLOW_VIEWBOX_SHAPE ?? 'straight';
  // Straight: flow points. Other shapes: [fraction of the captured path, local y offset], so every point sits on or beside the curve, dash or rotated line.
  const points = shapeName === 'straight' ? [[200, 120], [350, 120], [309, 120], [311, 120], [309.6, 121.3], [310.4, 118.9], [250, 125], [250, 132]] : [[0.1, 0], [0.3, 0], [0.45, 1.5], [0.5, 0], [0.52, -2.5], [0.55, 0], [0.62, 0.8], [0.7, 0], [0.9, 0], [0.5, 9]];
  const viewports = [[1, 0, 0], [0.7, 0, 0], [1.5, 0, 0], [2, -150, 0], [0.7, 13.37, -7.25], [1.5, 0.3, 0.6], [1.1, 33.3, 2.9]];
  const mode = process.env.WORKFLOW_VIEWBOX_MODE ?? 'translated'; let visible = 0, hidden = 0; const deltas = {};
  for (const tree of ['light', 'open', 'closed']) for (const [zoom, x, y] of viewports) for (const clip of clips) for (const [px, py] of points) {
    if (tree !== 'light' && (zoom !== 1.5 || clip !== clips[0])) continue;
    await evaluate(`window.fixture.init(${JSON.stringify(tree)},${zoom},${x},${y},${JSON.stringify(clip)})`);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const s = await evaluate('window.fixture.start()'); const t = await evaluate(shapeName === 'straight' ? `window.fixture.point(${px},${py})` : `window.fixture.along(${px},${py})`);
    await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: s.x, y: s.y});
    await call('Input.dispatchMouseEvent', {type: 'mousePressed', x: s.x, y: s.y, button: 'left', buttons: 1, clickCount: 1});
    await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: t.x, y: t.y, button: 'left', buttons: 1});
    // Oracle must be read with the dragged node in place, so the stack matches release time.
    const truth = await evaluate(`window.fixture.oracle(${t.x},${t.y})`);
    const before = await evaluate('window.fixture.probes()');
    if (mode === 'translated') await evaluate('window.fixture.shift()');
    await evaluate('window.fixture.watch()');
    await evaluate('window.fixture.settle()'); const rangesBefore = await evaluate('window.fixture.ranges()');
    await call('Input.dispatchMouseEvent', {type: 'mouseReleased', x: t.x, y: t.y, button: 'left', buttons: 0, clickCount: 1});
    const requests = await evaluate('window.fixture.requests()');
    truth ? visible++ : hidden++;
    assert.deepEqual(requests, truth ? ['low'] : [], `${tree} zoom=${zoom} pan=${x},${y} ${clip} at ${px},${py} -> client ${t.x},${t.y}`);
    assert.equal(await evaluate('window.fixture.probes()'), before, 'probe must be removed');
    // The probe's insert/remove must not schedule an overflow measurement (the drop is cancelled, so nothing else changes).
    await evaluate('window.fixture.settle()'); const delta = (await evaluate('window.fixture.ranges()')) - rangesBefore; deltas[delta] = (deltas[delta] ?? 0) + 1;
    if (!truth && tree === 'light' && zoom === 1 && clip === clips[0] && px === 350) { await evaluate('window.fixture.touchCard()'); await evaluate('window.fixture.settle()'); assert.ok(await evaluate('window.fixture.ranges()') > rangesBefore, 'control: a real card mutation is measured'); }
  }
  // Baseline: the same drop with no clip runs no probe. Probe drops must not measure more than that.
  await evaluate(`window.fixture.init('light',1,0,0,'none')`); await evaluate('window.fixture.settle()');
  { const s = await evaluate('window.fixture.start()'); const t = await evaluate('window.fixture.point(350,120)');
    await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: s.x, y: s.y}); await call('Input.dispatchMouseEvent', {type: 'mousePressed', x: s.x, y: s.y, button: 'left', buttons: 1, clickCount: 1});
    await call('Input.dispatchMouseEvent', {type: 'mouseMoved', x: t.x, y: t.y, button: 'left', buttons: 1}); await evaluate('window.fixture.shift()'); await evaluate('window.fixture.settle()');
    const before = await evaluate('window.fixture.ranges()'); await call('Input.dispatchMouseEvent', {type: 'mouseReleased', x: t.x, y: t.y, button: 'left', buttons: 0, clickCount: 1}); await evaluate('window.fixture.settle()');
    const baseline = (await evaluate('window.fixture.ranges()')) - before;
    assert.deepEqual(Object.keys(deltas).map(Number).filter(delta => delta > baseline), [], `probe drops measured more than baseline ${baseline}: ${JSON.stringify(deltas)}`); }
  assert.ok(visible > 0 && hidden > 0, `cases must include both outcomes (${visible}/${hidden})`);
  console.log(`node-drop-viewbox-clip ${mode} ${shapeName}: ${visible} visible, ${hidden} hidden cases passed`);
  await evaluate('window.fixture.canvas?.()');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
