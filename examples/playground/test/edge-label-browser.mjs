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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-edge-label-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas, createWorkflowRendererRegistry } from '../../packages/graphkit/src/index.ts';
    const host = document.querySelector('#canvas');
    const registry = createWorkflowRendererRegistry(error => { throw error.error; });
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'Source', position: { x: 40, y: 80 } }, { id: 'b', label: 'Target', position: { x: 550, y: 80 } }], edges: [{ id: 'ab', source: 'a', target: 'b', label: 'Failure branch', variant: 'failure', execution: 'unfinished' }] }, { jumps: false, renderers: registry });
    window.edgeLabelCanvas = canvas; window.edgeLabelRegistry = registry;
  `, resolveDir: root, sourcefile: 'edge-label-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/edge-label-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/edge-label-fixture.css"><style>#canvas{width:900px;height:500px}</style></head><body><div id="canvas"></div><script type="module" src="/edge-label-fixture.js"></script></body></html>'));
  server = createServer((request, response) => { const path = request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Edge label fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.edgeLabelCanvas && document.querySelector('[data-edge-label=ab]') && document.querySelector('[data-edge-failure=ab]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Failure marker fixture did not finish loading.');
  const positions = () => evaluate(`(() => {
    const label = document.querySelector('[data-edge-label=ab]').getBoundingClientRect();
    const mark = document.querySelector('[data-edge-failure=ab]').getBoundingClientRect();
    return { label: { left: label.left, right: label.right, width: label.width }, mark: { left: mark.left, right: mark.right, width: mark.width } };
  })()`);
  const check = async message => { const result = await positions(); assert.ok(result.label.width > 0 && result.mark.width > 0, 'Both marker and label must have measured geometry.'); assert.ok(result.mark.right < result.label.left, `${message}: ${JSON.stringify(result)}`); };
  await check('Marker must appear to the left of the label');
  await evaluate("window.edgeLabelCanvas.graphState.updateEdge('ab', { label: 'A much longer localized failure branch label' })");
  await check('Marker must move when the label grows');
  await evaluate('window.edgeLabelCanvas.setViewport({x: 80, y: 40, zoom: 1.5})');
  await check('Marker and label must stay separate after viewport transform');
  await evaluate("window.edgeLabelCanvas.graphState.updateEdge('ab', { labelShowBg: true, labelBgPadding: [7, 4], labelBgBorderRadius: 6, labelStyle: { fill: 'red' }, labelBgStyle: { fill: 'blue' }, interactionWidth: 0 })");
  const labelInfo = await evaluate(`(() => { const text = document.querySelector('[data-edge-label=ab]'); const bg = document.querySelector('[data-edge-label-background=ab]'); const t = text.getBoundingClientRect(); const r = bg.getBoundingClientRect(); return { textWidth: t.width, bgWidth: r.width, textFill: text.style.fill, bgFill: bg.style.fill, hit: document.querySelector('[data-edge-hit=ab]').style.pointerEvents }; })()`);
  assert.ok(labelInfo.bgWidth > labelInfo.textWidth); assert.equal(labelInfo.textFill, 'red'); assert.equal(labelInfo.bgFill, 'blue'); assert.equal(labelInfo.hit, 'none');
  const exportedLabel = await evaluate(`(async () => { let svg = ''; await window.edgeLabelCanvas.exportPng({ rasterize: async value => { svg = value; return new Blob(['png'], { type: 'image/png' }); } }); return svg.includes('data-edge-label-background="ab"'); })()`);
  assert.equal(exportedLabel, true, 'PNG clone must contain the label background.');
  const readPng = () => evaluate(`(async () => {
    const canvas = window.edgeLabelCanvas; const scene = document.querySelector('[data-workflow-scene]');
    const label = document.querySelector('[data-edge-label=ab]'); const bg = document.querySelector('[data-edge-label-background=ab]');
    const before = { scene: scene.outerHTML, text: label.outerHTML, background: bg.outerHTML, viewport: canvas.getViewport() };
    let mutationCount = 0; const observer = new MutationObserver(records => { mutationCount += records.length; }); observer.observe(scene, { subtree: true, attributes: true, childList: true, characterData: true });
    const bodyChanges = []; const bodyObserver = new MutationObserver(records => { for (const record of records) bodyChanges.push(...Array.from(record.addedNodes, node => '+' + node.nodeName), ...Array.from(record.removedNodes, node => '-' + node.nodeName)); }); bodyObserver.observe(document.body, { childList: true });
    const image = await createImageBitmap(await canvas.exportPng({ scale: 2, resolveImage: async () => { window.resolvedImages = (window.resolvedImages || 0) + 1; return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='; } }));
    const bitmap = document.createElement('canvas'); bitmap.width = image.width; bitmap.height = image.height; const ctx = bitmap.getContext('2d'); ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data; let magenta = 0, lime = 0, cyan = 0;
    for (let i = 0; i < pixels.length; i += 4) { if (pixels[i] > 235 && pixels[i + 1] < 20 && pixels[i + 2] > 235) magenta++; if (pixels[i] < 20 && pixels[i + 1] > 235 && pixels[i + 2] < 20) lime++; if (pixels[i] < 20 && pixels[i + 1] > 235 && pixels[i + 2] > 235) cyan++; }
    mutationCount += observer.takeRecords().length; observer.disconnect(); for (const record of bodyObserver.takeRecords()) bodyChanges.push(...Array.from(record.addedNodes, node => '+' + node.nodeName), ...Array.from(record.removedNodes, node => '-' + node.nodeName)); bodyObserver.disconnect();
    return { width: image.width, height: image.height, magenta, lime, cyan, mutationCount, bodyChanges, before, after: { scene: scene.outerHTML, text: label.outerHTML, background: bg.outerHTML, viewport: canvas.getViewport() } };
  })()`);
  await evaluate("document.querySelector('.graphkit-canvas').style.setProperty('--edge-test-paint', '#ff00ff'); window.edgeLabelCanvas.graphState.updateEdge('ab', { labelBgStyle: { fill: 'var(--edge-test-paint)' } })");
  const checkUnchanged = (evidence, message) => { const a = evidence.before.scene, b = evidence.after.scene; if (a !== b) { let i = 0; while (i < a.length && a[i] === b[i]) i++; throw new Error(`${message}: before=${a.slice(Math.max(0, i - 100), i + 160)} after=${b.slice(Math.max(0, i - 100), i + 160)}`); } assert.equal(evidence.mutationCount, 0, message); assert.deepEqual(evidence.bodyChanges, ['+IFRAME', '-IFRAME'], 'Measurement frame must be removed.'); assert.deepEqual(evidence.after.viewport, evidence.before.viewport, message); };
  const firstPng = await readPng(); assert.ok(firstPng.magenta > 50, `PNG must contain magenta background: ${firstPng.magenta}`); checkUnchanged(firstPng, 'PNG must not mutate live scene');
  await evaluate("window.edgeLabelCanvas.setViewport({x: -150, y: 30, zoom: 0.6}); document.querySelector('.graphkit-canvas').style.setProperty('--edge-test-paint', '#00ff00')");
  const secondPng = await readPng(); assert.ok(secondPng.lime > 50, `PNG must contain updated green background: ${secondPng.lime}`); checkUnchanged(secondPng, 'Theme/zoom export must not mutate live scene');
  assert.equal(secondPng.magenta, 0, 'PNG must use the current theme.');
  await call('Network.enable'); const network = []; const recordRequest = event => { const message = JSON.parse(event.data); if (message.method === 'Network.requestWillBeSent' && message.params.request.url.includes('workflow-export-image')) network.push(message.params.request.url); }; socket.addEventListener('message', recordRequest);
  await evaluate(`(() => { window.badgeClicks = 0; window.badgeDisposed = 0; window.probeConnected = 0; window.probeConstructed = 0; window.probeAttributes = 0; window.probeExecuted = 0; customElements.define('workflow-export-probe', class extends HTMLElement { static get observedAttributes() { return ['data-probe']; } constructor() { super(); window.probeConstructed++; } connectedCallback() { window.probeConnected++; } attributeChangedCallback() { window.probeAttributes++; } }); window.removeBadge = window.edgeLabelRegistry.register('edge-label', 'badge', container => {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); rect.setAttribute('x', '-30'); rect.setAttribute('y', '-15'); rect.setAttribute('width', '60'); rect.setAttribute('height', '30'); rect.setAttribute('fill', '#00ffff'); container.append(rect);
    const fo = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); fo.setAttribute('x', '-25'); fo.setAttribute('y', '-12'); fo.setAttribute('width', '50'); fo.setAttribute('height', '24'); const button = document.createElement('button'); button.textContent = 'Open'; button.addEventListener('click', () => window.badgeClicks++); fo.append(button); container.append(fo);
    const far = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); far.setAttribute('x', '1500'); far.setAttribute('y', '-12'); far.setAttribute('width', '160'); far.setAttribute('height', '40'); const content = document.createElement('workflow-export-probe'); content.setAttribute('data-probe', 'live'); content.style.cssText = 'display:block;width:160px;height:40px;background:#ff9900'; const image = document.createElement('img'); image.src = 'http://127.0.0.1:1/workflow-export-image.png'; content.append(image); const script = document.createElement('script'); script.textContent = 'parent.probeExecuted = (parent.probeExecuted || 0) + 1'; content.append(script); far.append(content); container.append(far);
    return { update() {}, dispose() { window.badgeDisposed++; } };
  }); window.edgeLabelCanvas.graphState.updateEdge('ab', { labelType: 'badge' }); })()`);
  await evaluate("document.querySelector('[data-renderer-edge-label=ab] button').focus()");
  assert.equal(await evaluate("document.activeElement === document.querySelector('[data-renderer-edge-label=ab] button')"), true, 'Custom label button must receive focus.');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  assert.equal(await evaluate('window.badgeClicks'), 1); assert.equal(await evaluate("!!window.edgeLabelCanvas.getSnapshot().edges[0].selected"), false);
  await evaluate("document.querySelector('[data-renderer-edge-label=ab]').style.display = 'none'");
  const connectedBefore = await evaluate('window.probeConnected');
  const constructedBefore = await evaluate('window.probeConstructed'); const attributesBefore = await evaluate('window.probeAttributes');
  const executedBefore = await evaluate('window.probeExecuted');
  await evaluate('new Promise(resolve => setTimeout(resolve, 100))'); network.length = 0;
  const customPng = await readPng(); assert.ok(customPng.cyan > 50, `PNG must contain custom SVG label: ${customPng.cyan}`); checkUnchanged(customPng, 'Custom label export must not mutate live scene');
  assert.ok(customPng.width > 3500, `PNG must include hidden custom HTML outside the graph: width=${customPng.width}`);
  assert.equal(await evaluate('window.probeConnected'), connectedBefore, 'Export must not reconnect host custom elements.');
  assert.equal(await evaluate('window.probeConstructed'), constructedBefore, 'Export must not construct host custom elements.'); assert.equal(await evaluate('window.probeAttributes'), attributesBefore, 'Export must not invoke host attribute callbacks.');
  assert.equal(await evaluate('window.probeExecuted'), executedBefore, 'Sandbox must not execute host scripts.');
  assert.equal(await evaluate('window.resolvedImages'), 1, 'Host image resolver must be used.'); assert.deepEqual(network, [], 'Sandbox must not fetch the source image.'); socket.removeEventListener('message', recordRequest);
  await evaluate('window.removeBadge()'); assert.equal(await evaluate('window.badgeDisposed'), 1); assert.equal(await evaluate("document.querySelector('[data-renderer-edge-label=ab]')"), null);
  console.log(`Chromium edge-label regression passed: marker separation, zoom and PNG theme; magenta=${firstPng.magenta}, green=${secondPng.lime}.`);
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
