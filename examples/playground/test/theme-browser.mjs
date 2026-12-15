import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable && !process.argv.includes('--serve')) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-theme-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/theme-browser-fixture.ts')], outfile: join(root, 'test/theme-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/theme-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/theme-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/theme-parity.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Theme demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Theme fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.themeTestCanvas && document.querySelector('[data-node-id=start]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Theme fixture did not finish loading.');
  const inspect = async () => evaluate(`(async () => {
    const host = document.querySelector('#canvas');
    const node = host.querySelector('[data-node-id=start]');
    const edge = host.querySelector('[data-edge-id=link]');
    node.focus();
    const nodeStyle = getComputedStyle(node), edgeStyle = getComputedStyle(edge), hostStyle = getComputedStyle(host.querySelector('.graphkit-canvas'));
    const resolveToken = name => { const probe = document.createElement('span'); probe.style.color = 'var(' + name + ')'; host.append(probe); const value = getComputedStyle(probe).color; probe.remove(); return value; };
    const tokens = { fill: resolveToken('--bh-diagram-node-fill'), border: resolveToken('--bh-color-border'), edge: resolveToken('--bh-color-border-info'), focus: resolveToken('--bh-color-border-focus') };
    const png = await window.themeTestCanvas.exportPng({ scale: 1 });
    const image = new Image(); const url = URL.createObjectURL(png);
    try {
      image.src = url; await image.decode();
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
      const context = c.getContext('2d'); context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, c.width, c.height).data;
      const counts = {}; for (let i = 0; i < pixels.length; i += 4) {
        const color = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]].join(',');
        counts[color] = (counts[color] || 0) + 1;
      }
      return { graph: window.themeTestCanvas.getSnapshot(), viewport: window.themeTestCanvas.getViewport(),
        background: hostStyle.backgroundColor, fill: nodeStyle.backgroundColor, border: nodeStyle.borderColor,
        edge: edgeStyle.stroke, focus: nodeStyle.outlineColor, outlineStyle: nodeStyle.outlineStyle,
        tokens, counts, size: [image.width, image.height] };
    } finally { URL.revokeObjectURL(url); }
  })()`);
  const light = await inspect();
  await evaluate("document.documentElement.dataset.theme = 'dark'");
  const dark = await inspect();
  const rgba = color => { const parts = color.match(/\d+/g).map(Number); return [...parts.slice(0, 3), 255].join(','); };
  for (const property of ['background', 'fill', 'border', 'edge']) assert.notEqual(light[property], dark[property], `${property} must follow theme tokens.`);
  for (const [name, result] of [['light', light], ['dark', dark]]) {
    for (const property of ['fill', 'border', 'edge', 'focus']) assert.equal(result[property], result.tokens[property], `${name} ${property} must use its Beehexa token.`);
  }
  assert.equal(light.outlineStyle, 'solid'); assert.equal(dark.outlineStyle, 'solid');
  assert.deepEqual(dark.graph, light.graph); assert.deepEqual(dark.viewport, light.viewport);
  assert.deepEqual(dark.size, light.size);
  for (const [name, result] of [['light', light], ['dark', dark]]) {
    assert.ok((result.counts[rgba(result.fill)] ?? 0) > 100, `${name} PNG must contain its node fill.`);
    assert.ok((result.counts[rgba(result.edge)] ?? 0) > 5, `${name} PNG must contain its edge color.`);
  }
  await evaluate("document.documentElement.dataset.theme = 'light'");
  const restored = await inspect();
  for (const property of ['background', 'fill', 'border', 'edge', 'focus']) assert.equal(restored[property], light[property], `${property} must restore after switching back.`);
  assert.deepEqual(restored.graph, light.graph); assert.deepEqual(restored.viewport, light.viewport);
  console.log('Chromium theme regression passed: live node, edge, focus, PNG and graph/viewport preservation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
