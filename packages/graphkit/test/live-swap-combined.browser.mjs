import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'live-swap-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/live-swap-combined.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  const controlled = !!process.env.CONTROLLED;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${controlled ? 'controlled' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  await wait("document.querySelector('#result')?.textContent === 'ready'");
  const frames = () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
  await frames(); const base = await evaluate('fixture.sample()');
  if (process.env.DUMP) console.log(JSON.stringify(base));
  const THEME = 'rgb(11, 22, 33)';
  const preserved = (s, label) => {
    assert.deepEqual(s.errors, [], `${label}: renderer errors`);
    assert.deepEqual(s.viewport, base.viewport, `${label}: viewport changed`);
    assert.deepEqual(s.selected, ['a', 'b'], `${label}: selection lost`);
    assert.deepEqual(s.sameElements, { a: true, b: true, edge: true }, `${label}: node/edge element remounted`);
    assert.deepEqual(s.rectB, base.rectB, `${label}: built-in node geometry changed`);
  };
  assert.deepEqual(base.viewport, { x: 37, y: 21, zoom: 1.3 }); assert.deepEqual(base.selected, ['a', 'b']); assert.equal(base.versionA, 'v1'); assert.ok(!base.fillsB.includes(THEME));
  await evaluate('fixture.theme()'); await frames(); const themed = await evaluate('fixture.sample()'); preserved(themed, 'theme');
  assert.ok(themed.fillsB.includes(THEME), `theme: built-in node not repainted ${JSON.stringify(themed.fillsB.filter(x => x !== 'rgba(0, 0, 0, 0)'))}`); assert.ok(themed.fillsA.includes(THEME), 'theme: custom renderer not repainted');
  assert.deepEqual(themed.log, ['mount v1 a'], 'theme remounted the renderer');
  await evaluate('fixture.language()'); await frames(); const spoken = await evaluate('fixture.sample()'); preserved(spoken, 'language');
  assert.equal(spoken.ariaA, 'Nút Alpha; vào 0; ra 1'); assert.equal(spoken.ariaB, 'Nút Beta; vào 1; ra 0'); assert.equal(spoken.minimap, 'Bản đồ nhỏ', 'language: minimap label');
  assert.deepEqual(spoken.log, ['mount v1 a'], 'language remounted the renderer'); assert.ok(spoken.fillsB.includes(THEME), 'language lost theme');
  await evaluate('fixture.renderer()'); await frames(); const swapped = await evaluate('fixture.sample()'); preserved(swapped, 'renderer');
  assert.deepEqual(swapped.log, ['mount v1 a', 'dispose v1 a', 'mount v2 a'], `renderer: lifecycle ${swapped.log}`);
  assert.equal(swapped.versionA, 'v2'); assert.equal(swapped.textA, 'v2:Alpha'); assert.deepEqual(swapped.seen.a, { version: 'v2', selected: true }, 'renderer: v2 lost selection state');
  assert.equal(swapped.ariaA, 'Nút Alpha; vào 0; ra 1', 'renderer swap lost language'); assert.ok(swapped.fillsA.includes(THEME) && swapped.fillsB.includes(THEME), 'renderer swap lost theme');
  // Edge, edge-label and handle renderer swaps: each remounts only its own renderer, once, and keeps the viewport, the
  // node and edge selection, the node, edge and hit-path elements, and the edge, label, handle and node geometry.
  assert.deepEqual(base.partVersions, { edge: 'v1', label: 'v1', labelText: 'v1:Link', handleC: 'v1', handleD: 'v1' }, `parts mounted ${JSON.stringify(base.partVersions)}`);
  assert.deepEqual(base.selectedEdges, ['f']); assert.ok(base.partGeometry.edgePath && base.partGeometry.labelBox && base.partGeometry.handleC && base.partGeometry.handleD, `part geometry ${JSON.stringify(base.partGeometry)}`);
  let previous = swapped;
  for (const [step, kind, expected] of [['edgeRenderer', 'edge', ['f']], ['labelRenderer', 'edge-label', ['e']], ['handleRenderer', 'handle', ['["c","source","out"]', '["d","target","in"]']]]) {
    await evaluate(`fixture.${step}()`); await frames(); const s = await evaluate('fixture.sample()'); preserved(s, step);
    assert.deepEqual(s.log, swapped.log, `${step}: node renderer touched`);
    assert.deepEqual(s.selectedEdges, ['f'], `${step}: edge selection lost`);
    assert.deepEqual(s.samePartElements, { c: true, d: true, hitE: true, hitF: true, edgeF: true }, `${step}: node, edge or hit element remounted`);
    assert.deepEqual(s.partGeometry, base.partGeometry, `${step}: geometry changed`);
    const added = s.parts.slice(previous.parts.length);
    assert.deepEqual([...added].sort(), [...expected.map(id => `dispose ${kind} v1 ${id}`), ...expected.map(id => `mount ${kind} v2 ${id}`)].sort(), `${step}: lifecycle ${JSON.stringify(added)}`);
    assert.ok(added.findIndex(x => x.startsWith('mount')) > added.findLastIndex(x => x.startsWith('dispose')), `${step}: v2 mounted before v1 was disposed ${JSON.stringify(added)}`);
    previous = s;
  }
  const after = previous;
  assert.deepEqual(after.partVersions, { edge: 'v2', label: 'v2', labelText: 'v2:Link', handleC: 'v2', handleD: 'v2' }, `parts swapped ${JSON.stringify(after.partVersions)}`);
  console.log(`F24 ${controlled ? 'controlled' : 'managed'}: edge, edge-label and handle renderers swapped v1->v2; lifecycle ${JSON.stringify(after.parts.slice(base.parts.length))}; edge selection ${after.selectedEdges}; geometry kept.`);
  assert.equal(after.partSeen['edge:f'].selected, true, 'edge v2 lost selection state'); assert.equal(after.partSeen['edge:f'].path, base.partSeen['edge:f'].path, 'edge v2 path changed');
  console.log(`F24 ${controlled ? 'controlled' : 'managed'}: theme, language and renderer swapped live; viewport ${JSON.stringify(swapped.viewport)}, selection ${swapped.selected}, node/edge elements kept, renderer v1->v2 once.`);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
