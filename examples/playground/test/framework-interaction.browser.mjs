// Chromium: drag, connect, keyboard delete and gesture ownership on framework-rendered content in
// the JavaScript (baseline), Vue and React hosts from demo/framework-hosts.ts and demo/framework-renderers.ts.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-framework-interaction-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({
    entryPoints: [join(root, 'test/framework-interaction-fixture.ts')], outdir: join(root, 'test/out'), bundle: true, format: 'esm', write: false, logLevel: 'silent',
    alias: { '@beehexa/graphkit': join(root, 'test/framework-interaction-shim.ts') },
    define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false', 'process.env.NODE_ENV': '"production"' },
  });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  const section = id => `<section><h2>${id}</h2><div class="framework-canvas" id="${id}-canvas" style="width:700px;height:360px"></div></section>`;
  files.set('/', `<!doctype html><html lang="en" data-theme="light"><head><link rel="stylesheet" href="/dist/framework-interaction-fixture.css"></head><body>${['javascript', 'vue', 'react'].map(section).join('')}<script type="module" src="/dist/framework-interaction-fixture.js"></script></body></html>`);
  server = createServer((request, response) => { const content = files.get(request.url); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': request.url === '/' ? 'text/html; charset=utf-8' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1000,1400', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 20000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(r => setTimeout(r, 50)); }
  if (!target) throw new Error('Framework interaction fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate('window.interactionFixture?.ready === true || window.interactionFixture?.error'); } catch {} if (!ready) await new Promise(r => setTimeout(r, 50)); }
  if (typeof ready === 'string') throw new Error(`Fixture failed: ${ready}`);
  assert.equal(ready, true, 'Framework interaction fixture did not finish loading.');
  const settle = () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))))');
  const center = async selector => { const p = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); assert.ok(p, `Missing element ${selector}`); return p; };
  const mouse = (type, p, buttons = 0) => call('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 });
  const drag = async (from, to) => { await mouse('mouseMoved', from); await mouse('mousePressed', from, 1); for (let i = 1; i <= 8; i++) await mouse('mouseMoved', { x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 }, 1); await mouse('mouseReleased', to); await settle(); };
  const key = async (k, code = k) => { const text = k === ' ' ? ' ' : undefined; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: k === ' ' ? 32 : k === 'Enter' ? 13 : k === 'Delete' ? 46 : 0, text }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: k === ' ' ? 32 : k === 'Enter' ? 13 : k === 'Delete' ? 46 : 0 }); await settle(); };
  const model = id => evaluate(`(() => { const c = window.interactionFixture.canvasOf('${id}'); const s = c.getSnapshot(); return { nodes: s.nodes.map(n => ({ id: n.id, x: n.position.x, y: n.position.y, selected: !!n.selected })), edges: s.edges.map(e => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, targetHandle: e.targetHandle ?? null })), viewport: c.getViewport() }; })()`);
  const reset = async id => { await evaluate(`window.interactionFixture.reset('${id}')`); await settle(); };
  const count = (id, node) => evaluate(`document.querySelector('#${id}-canvas [data-node-id="${node}"] [data-framework-card] button')?.textContent`);
  const results = {};
  for (const id of ['javascript', 'vue', 'react']) {
    const r = results[id] = {}; const s = `#${id}-canvas`;
    // 1. Drag a node by its framework-rendered label (no stopPropagation there): must move the model.
    await reset(id);
    let p = await center(`${s} [data-node-id="custom"] [data-label]`);
    await drag(p, { x: p.x + 40, y: p.y + 30 });
    r.dragByLabel = (await model(id)).nodes.find(n => n.id === 'custom');
    // 2. Drag starting on the framework button (stops pointerdown): node must stay; button stays clickable.
    await reset(id);
    const before = await count(id, 'custom');
    p = await center(`${s} [data-node-id="custom"] [data-framework-card] button`);
    await drag(p, { x: p.x + 40, y: p.y + 30 });
    r.dragByButton = { node: (await model(id)).nodes.find(n => n.id === 'custom'), countBefore: before, countAfter: await count(id, 'custom') };
    // 3. Pane pan from empty space still works.
    await reset(id);
    const box = await evaluate(`(() => { const r = document.querySelector("${s}").getBoundingClientRect(); return { x: r.x, y: r.y }; })()`); const empty = { x: box.x + 240, y: box.y + 150 }; r.panePanHit = await evaluate(`document.elementFromPoint(${empty.x}, ${empty.y})?.outerHTML.slice(0, 120)`);
    await drag(empty, { x: empty.x - 60, y: empty.y - 20 }); r.panePanHit2 = await evaluate(`document.elementFromPoint(${empty.x}, ${empty.y})?.outerHTML.slice(0, 120)`);
    r.panePan = (await model(id)).viewport;
    // 4. Wheel over framework content still reaches the canvas (stopPropagation is pointerdown-only).
    await reset(id);
    p = await center(`${s} [data-node-id="custom"] [data-label]`);
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY: -200 }); await settle();
    r.wheelOverCard = (await model(id)).viewport;
    // 5. Pointer-drag connect starting on the framework handle button.
    await reset(id);
    p = await center(`${s} [data-node-id="start"] [data-handle-id="out"]`);
    let q = await center(`${s} [data-node-id="other"] [data-handle-id="in2"]`);
    await drag(p, q);
    r.connectFromFrameworkHandle = (await model(id)).edges.filter(e => e.id !== 'start-custom');
    r.sourceHandleTextAfterDrag = await evaluate(`document.querySelector('${s} [data-node-id="start"] [data-handle-id="out"] button').textContent`);
    // 5b. Plain click on the framework handle resizes it and creates no edge or pending connection.
    await reset(id);
    p = await center(`${s} [data-node-id="start"] [data-handle-id="out"] button`);
    await mouse('mouseMoved', p); await mouse('mousePressed', p, 1); await mouse('mouseReleased', p); await settle();
    r.plainClick = { text: await evaluate(`document.querySelector('${s} [data-node-id="start"] [data-handle-id="out"] button').textContent`), edges: (await model(id)).edges.length };
    await key('Escape');
    // 6. Pointer-drag connect from a default handle onto a framework handle target.
    await reset(id);
    p = await center(`${s} [data-node-id="plain"] [data-handle-id="pout"]`);
    q = await center(`${s} [data-node-id="other"] [data-handle-id="in2"]`);
    await drag(p, q);
    r.connectOntoFrameworkHandle = (await model(id)).edges.filter(e => e.id !== 'start-custom');
    // 7. Keyboard click-connect: Enter on the source framework handle, Enter on the target framework handle.
    await reset(id);
    await evaluate(`document.querySelector('${s} [data-node-id="start"] [data-handle-id="out"] button').focus()`); await key('Enter');
    await evaluate(`document.querySelector('${s} [data-node-id="other"] [data-handle-id="in2"] button').focus()`); await key('Enter');
    r.keyboardConnect = (await model(id)).edges.filter(e => e.id !== 'start-custom');
    await key('Escape');
    // 8. Keyboard select (Space on focused node) then Delete.
    await reset(id);
    await evaluate(`document.querySelector('${s} [data-node-id="custom"]').focus()`); await key(' ', 'Space');
    r.keyboardSelected = (await model(id)).nodes.find(n => n.id === 'custom')?.selected ?? null;
    await key('Delete'); await settle();
    const after = await model(id);
    r.keyboardDelete = { nodePresent: after.nodes.some(n => n.id === 'custom'), incidentEdgePresent: after.edges.some(e => e.id === 'start-custom'), domCard: await evaluate(`!!document.querySelector('${s} [data-node-id="custom"]')`) };
  }
  results.rendererFailures = await evaluate('window.interactionFixture.failures');
  console.log(JSON.stringify(results, null, 1));
  const problems = [];
  const check = (ok, message) => { if (!ok) problems.push(message); };
  for (const [id, r] of Object.entries(results)) {
    if (id === 'rendererFailures') continue;
    check(r.dragByLabel?.x === 340 && r.dragByLabel?.y === 70, `${id}: drag by framework label must move custom to 340,70 (got ${JSON.stringify(r.dragByLabel)})`);
    check(r.dragByButton.node.x === 300 && r.dragByButton.node.y === 40, `${id}: drag starting on framework button must not move the node`);
    check(r.panePan.x === -60 && r.panePan.y === -20, `${id}: pane pan from empty space must work (got ${JSON.stringify(r.panePan)})`);
    check(r.wheelOverCard.x !== 0 || r.wheelOverCard.y !== 0 || r.wheelOverCard.zoom !== 1, `${id}: wheel over framework content must reach the canvas`);
    const attached = edges => edges.length === 1 && edges[0].target === 'other' && edges[0].targetHandle === 'in2';
    check(attached(r.connectOntoFrameworkHandle) && r.connectOntoFrameworkHandle[0].source === 'plain', `${id}: connect onto framework target handle (got ${JSON.stringify(r.connectOntoFrameworkHandle)})`);
    check(attached(r.keyboardConnect) && r.keyboardConnect[0].source === 'start' && r.keyboardConnect[0].sourceHandle === 'out', `${id}: keyboard connect between framework handles (got ${JSON.stringify(r.keyboardConnect)})`);
    // A framework-rendered handle is still a handle: drag-connect must work in every host, and must not also fire the handle's click toggle.
    check(attached(r.connectFromFrameworkHandle) && r.connectFromFrameworkHandle[0].source === 'start', `${id}: pointer connect from framework handle (got ${JSON.stringify(r.connectFromFrameworkHandle)})`);
    check(r.sourceHandleTextAfterDrag === 'Port', `${id}: drag-connect must not also fire the handle click (got ${r.sourceHandleTextAfterDrag})`);
    check(r.plainClick.text === 'Wide port' && r.plainClick.edges === 1, `${id}: plain click must resize the handle without connecting (got ${JSON.stringify(r.plainClick)})`);
    check(r.keyboardSelected === true, `${id}: Space must select the focused node`);
    check(!r.keyboardDelete.nodePresent && !r.keyboardDelete.incidentEdgePresent && !r.keyboardDelete.domCard, `${id}: Delete must remove node, incident edge and framework content`);
  }
  check(results.rendererFailures.length === 0, `renderer failures: ${results.rendererFailures.join('; ')}`);
  for (const id of ['javascript', 'vue', 'react']) await evaluate(`window.interactionFixture.instances['${id}'].dispose()`);
  const leftovers = await evaluate("document.querySelectorAll('.graphkit-canvas, [data-framework-card], [data-framework-handle]').length");
  check(leftovers === 0, `dispose left ${leftovers} canvas or framework elements`);
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
  else console.log('Framework interaction passed in Chromium for JavaScript, Vue and React: drag, pane pan, wheel, pointer and keyboard connect, keyboard select/delete, cleanup.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
