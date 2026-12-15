import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'nested-export-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/nested-resize-export.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  const controlled = !!process.env.CONTROLLED; const zoom = Number(process.env.ZOOM ?? 1); const handle = process.env.HANDLE ?? 'se'; if (!['se', 'e', 's', 'nw'].includes(handle)) throw Error('HANDLE must be se, e, s or nw.');
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?handle=${handle}&${process.env.NOEXPAND ? 'noexpand&' : ''}${process.env.PLAIN ? 'plain&' : ''}${controlled ? 'controlled' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  await wait("document.querySelector('#result')?.textContent === 'ready'");
  const frames = () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  // Headless Chromium's default layout viewport (~765x365) clips the 800x600 host, so at ZOOM=2 the handle (and the
  // drag path) lie off-screen and CDP mouse events hit nothing. Size the viewport to cover the host plus the drag path.
  await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaluate(`fixture.zoom(${zoom})`); await frames();
  const before = await evaluate('fixture.sample()');
  const mouse = (type, x, y, buttons) => call('Input.dispatchMouseEvent', { type, x, y, buttons, button: 'left', clickCount: 1 });
  const h = await evaluate('fixture.handle()'); const view = await evaluate('[document.documentElement.clientWidth, document.documentElement.clientHeight]'); if (!process.env.NORESIZE) for (const [px, py] of [[h.x, h.y], [h.x + { se: 240, e: 240, s: 0, nw: -60 }[handle] * zoom, h.y + { se: 120, e: 0, s: 120, nw: -80 }[handle] * zoom]]) assert.ok(px >= 0 && py >= 0 && px < view[0] && py < view[1], `pointer ${px},${py} outside viewport ${view}`); if (process.env.DUMP) console.log('handle', JSON.stringify(h), await evaluate(`(() => { const e = document.elementFromPoint(${h.x}, ${h.y}); return e.outerHTML.slice(0, 200) + ' in ' + e.closest('[data-node-id]')?.dataset.nodeId; })()`)); const DX = { se: 240, e: 240, s: 0, nw: -60 }[handle], DY = { se: 120, e: 0, s: 120, nw: -80 }[handle]; const grow = handle === 'nw' ? -1 : 1; // flow units
  if (!process.env.NORESIZE) { await mouse('mouseMoved', h.x, h.y, 0); await mouse('mousePressed', h.x, h.y, 1);
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', h.x + DX * zoom * i / 6, h.y + DY * zoom * i / 6, 1);
  await mouse('mouseReleased', h.x + DX * zoom, h.y + DY * zoom, 0); } await frames();
  const after = await evaluate('fixture.sample()');
  // exportPng must settle; a stalled export fails with the stage it stopped at instead of hanging the run.
  let stageTimer; const exported = await Promise.race([call('Runtime.evaluate', { expression: 'fixture.exported()', returnByValue: true, awaitPromise: true }).then(r => r.result.value), new Promise((_, reject) => { stageTimer = setTimeout(async () => reject(Error(`exportPng did not settle within 20 s at zoom ${zoom} (stage ${await evaluate('window.exportStage')})`)), 20000); })]); clearTimeout(stageTimer);
  if (process.env.DUMP) console.log(JSON.stringify({ before, after, exported }, null, 1));
  const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
  const B = after.bounds;
  // Resize happened and expanded the parent (nested resize/expand).
  for (const id of Object.keys(B)) for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(B[id][k], after.live[id][k]), `${id}.${k}: rendered ${after.live[id][k]} vs committed ${B[id][k]}`);
  // Export geometry: every node box in the exported SVG equals the rendered flow box.
  for (const id of Object.keys(B)) { const e = exported.boxes[id]; assert.ok(e, `${id} missing from export`); for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(e[k], after.live[id][k]), `export ${id}.${k}: ${e[k]} vs rendered ${after.live[id][k]}`); }
  // The exported scene covers all nodes and the PNG raster has the same aspect as the exported scene.
  const [vx, vy, vw, vh] = exported.viewBox; for (const id of Object.keys(B)) assert.ok(B[id].x >= vx - 0.5 && B[id].y >= vy - 0.5 && B[id].x + B[id].width <= vx + vw + 0.5 && B[id].y + B[id].height <= vy + vh + 0.5, `${id} outside export viewBox`);
  assert.equal(exported.png.type, 'image/png'); assert.ok(Math.abs(exported.png.width / exported.png.height - vw / vh) < 0.01, `png ${exported.png.width}x${exported.png.height} vs viewBox ${vw}x${vh}`);
  console.log(`F08 export-geometry ok (${handle}${controlled ? ', controlled' : ''}): I ${JSON.stringify(B.I)} G ${JSON.stringify(B.G)} export boxes ${JSON.stringify(exported.boxes)}`);
  // The pointer delta (flow units) sets the resized size.
  assert.ok(near(B.I.width, before.bounds.I.width + grow * DX) && near(B.I.height, before.bounds.I.height + grow * DY), `inner not resized: ${JSON.stringify(B.I)}`);
  if (process.env.NOEXPAND) {
    // Source (Vue Flow 1.48.2 applyChanges): parent expansion runs only for `expandParent` children; without it (and
    // without extent 'parent') the child overflows and the parent box is left exactly as it was.
    for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(B.G[k], before.bounds.G[k]), `parent ${k} changed without expandParent: ${B.G[k]} vs ${before.bounds.G[k]}`);
    assert.ok(B.I.x + B.I.width > B.G.x + B.G.width + 0.5 || B.I.y + B.I.height > B.G.y + B.G.height + 0.5 || B.I.x < B.G.x - 0.5 || B.I.y < B.G.y - 0.5, `child did not overflow its parent: G ${JSON.stringify(B.G)} I ${JSON.stringify(B.I)}`);
    console.log(`F08 noexpand ${controlled ? 'controlled' : 'managed'} zoom ${zoom}: I ${JSON.stringify(B.I)} overflows unchanged G ${JSON.stringify(B.G)}`);
  } else {
  // Source (Vue Flow applyChanges/handleParentExpand): an expandParent child that outgrows its parent on any side grows the parent.
  assert.ok(B.G.x <= B.I.x + 0.5 && B.G.y <= B.I.y + 0.5 && B.G.x + B.G.width >= B.I.x + B.I.width - 0.5 && B.G.y + B.G.height >= B.I.y + B.I.height - 0.5, `parent did not expand: G ${JSON.stringify(B.G)} I ${JSON.stringify(B.I)}`);
  assert.ok(B.G.width > before.bounds.G.width || B.G.height > before.bounds.G.height, 'parent size unchanged');
  // handleParentExpand: left/top overflow moves the parent by the overflow and widens it by as much (right/bottom edge
  // kept); right/bottom overflow widens it by the overflow. So the parent becomes the union of its old box and the child.
  const G0 = before.bounds.G; const left = Math.min(G0.x, B.I.x), top = Math.min(G0.y, B.I.y);
  const sourceG = { x: left, y: top, width: Math.max(G0.x + G0.width, B.I.x + B.I.width) - left, height: Math.max(G0.y + G0.height, B.I.y + B.I.height) - top };
  for (const k of ['x', 'y', 'width', 'height']) assert.ok(near(B.G[k], sourceG[k]), `parent ${k}: ${B.G[k]}, source rule ${sourceG[k]} (G ${JSON.stringify(B.G)}, expected ${JSON.stringify(sourceG)})`);
  console.log(`F08 ${controlled ? 'controlled' : 'managed'} zoom ${zoom}: I ${JSON.stringify(B.I)} expanded G ${JSON.stringify(B.G)}; export boxes match rendered; png ${exported.png.width}x${exported.png.height}, viewBox ${exported.viewBox}`);
  }
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
