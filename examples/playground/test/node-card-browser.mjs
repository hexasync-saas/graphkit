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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-card-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    const shapes = ['rect', 'diamond', 'ellipse', 'stadium'];
    window.overflowEvents = [];
    window.cardCanvas = createWorkflowCanvas(document.querySelector('#canvas'), {
      nodes: shapes.flatMap((shape, index) => ['auto','fixed'].map(mode => ({ id: shape + '-' + mode, label: shape, shape, position: { x: 50 + index * 190, y: mode === 'auto' ? 60 : 620 }, width: 150, ...(mode === 'fixed' ? {height:90} : {}), cardLook: { title: 'Đồng bộ đơn hàng với tên rất dài và không mất thông tin', kindLabel: 'Tác vụ', execution: { state: 'unfinished', label: 'Đang xử lý' } } }))), edges: []
    }, { jumps: false, onNodeContentOverflow: event => window.overflowEvents.push(event) });
  `, resolveDir: root, sourcefile: 'card-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/card-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/card-fixture.css"><style>#canvas{width:1000px;height:850px}</style></head><body><div id="canvas"></div><script type="module" src="/card-fixture.js"></script></body></html>'));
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
  if (!target) throw new Error('Card fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.cardCanvas && document.querySelectorAll('[data-workflow-node-card]').length === 8)"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Card fixture did not finish loading.');
  const measurements = async zoom => {
    await evaluate(`(async () => { window.cardCanvas.setViewport({ x: 0, y: 0, zoom: ${zoom} }); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()`);
    return evaluate(`([...document.querySelectorAll('[data-node-id]')].map(node => {
      const card = node.querySelector('[data-workflow-node-card]'); const detail = card.dataset.detail;
      const title = card.querySelector(detail === 'overview' ? '[data-card-overview] [data-card-field=title]' : '[data-card-rows] [data-card-field=title]');
      const box = node.getBoundingClientRect(), text = title.getBoundingClientRect();
      const range = document.createRange(); range.selectNodeContents(title);
      const lines = [...range.getClientRects()].map(line => ({ left:line.left, right:line.right, top:line.top, bottom:line.bottom }));
      const style = getComputedStyle(title);
      return { id: node.dataset.nodeId, detail, node: {left:box.left, right:box.right, top:box.top, bottom:box.bottom}, title: {left:text.left, right:text.right, top:text.top, bottom:text.bottom}, lines, visibility:style.visibility, fontSize:style.fontSize, textOverflow:style.textOverflow, aria:node.getAttribute('aria-label') };
    }))`);
  };
  await evaluate('window.cardCanvas.setViewport({x:0,y:0,zoom:1})');
  const insets = await evaluate(`(()=>{const styles=id=>{const node=document.querySelector('[data-node-id=\"'+id+'\"]');return {padding:getComputedStyle(node).paddingLeft,width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,text:node.querySelector('[data-card-rows]').textContent}};return {fixed:styles('diamond-fixed'),auto:styles('stadium-auto')}})()`);
  assert.equal(insets.fixed.padding,'0px'); assert.equal(insets.fixed.width,150); assert.equal(insets.fixed.height,90); assert.ok(insets.fixed.text.includes('Đang xử lý'));
  assert.equal(insets.auto.padding,'8px');
  const lineCount = () => evaluate(`(()=>{const title=document.querySelector('[data-node-id="diamond-fixed"] [data-card-rows] [data-card-field=title]');const range=document.createRange();range.selectNodeContents(title);return range.getClientRects().length})()`);
  const improvedLines = await lineCount();
  await evaluate(`(()=>{const node=document.querySelector('[data-node-id="diamond-fixed"]');node.style.paddingLeft='8px';node.style.paddingRight='8px'})()`);
  const duplicatedLines = await lineCount(); assert.ok(improvedLines < duplicatedLines, `Expected fewer title lines with one inset: ${improvedLines} vs ${duplicatedLines}`);
  await evaluate(`(()=>{const node=document.querySelector('[data-node-id="diamond-fixed"]');node.style.paddingLeft='0';node.style.paddingRight='0'})()`);
  await evaluate("window.cardCanvas.graphState.updateNode('diamond-fixed',{style:{padding:'20px'}})");
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-node-id="diamond-fixed"]')).paddingLeft`),'20px');
  await evaluate("window.cardCanvas.graphState.updateNode('diamond-fixed',{style:undefined})");
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-node-id="diamond-fixed"]')).paddingLeft`),'0px');
  const full = await measurements(1); const overview = await measurements(.5);
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  const events = await evaluate('window.overflowEvents');
  for (const shape of ['diamond', 'ellipse', 'stadium']) assert.ok(events.some(event => event.id === `${shape}-fixed` && event.status === 'overflow'), `${shape} must report measured overflow: ${JSON.stringify(events)}`);
  assert.equal(events.some(event => event.id.endsWith('-auto') && event.status !== 'fits'), false, 'Auto-sized cards must report that their content fits.');
  assert.deepEqual(await evaluate("(() => { const node = window.cardCanvas.graphState.getNode('diamond-fixed'); return {width:node.width,height:node.height}; })()"), { width: 150, height: 90 }, 'Advisory must not change host geometry.');
  await evaluate("window.cardCanvas.graphState.updateNode('diamond-fixed', { width: 500, height: 500, cardLook: { title: 'OK' } })");
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  assert.equal(await evaluate("window.overflowEvents.filter(event => event.id === 'diamond-fixed').at(-1)?.status"), 'fits', 'The host resize must report recovery.');
  const countBeforePan = await evaluate('window.overflowEvents.length');
  await evaluate("window.cardCanvas.setViewport({x: 40, y: 20, zoom: .5}); document.fonts.dispatchEvent(new Event('loadingdone'))");
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  assert.equal(await evaluate('window.overflowEvents.length'), countBeforePan, 'Unchanged measurements after pan and font recheck must not repeat advisories.');
  await evaluate("window.originalPointInFill = SVGGeometryElement.prototype.isPointInFill; SVGGeometryElement.prototype.isPointInFill = undefined; document.fonts.dispatchEvent(new Event('loadingdone'))");
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  assert.equal(await evaluate("window.overflowEvents.filter(event => event.id === 'diamond-fixed').at(-1)?.status"), 'unresolved', 'An unavailable outline API must not report a fit.');
  await evaluate("SVGGeometryElement.prototype.isPointInFill = window.originalPointInFill; document.fonts.dispatchEvent(new Event('loadingdone'))");
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  assert.equal(await evaluate("window.overflowEvents.filter(event => event.id === 'diamond-fixed').at(-1)?.status"), 'fits');
  // Real layout and ResizeObserver evidence for opt-in intrinsic width. The host
  // position stays authoritative; routing receives the measured box.
  await evaluate("window.cardCanvas.graphState.addNode({id:'content-width',label:'Long content',position:{x:20,y:20},cardLook:{sizing:'content',title:'A long workflow step title that needs more room than the ordinary fixed card'}})");
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  const contentWidth = await evaluate(`(() => { const node=document.querySelector('[data-node-id="content-width"]'); const box=node.getBoundingClientRect(); const base=parseFloat(getComputedStyle(document.documentElement).fontSize)*15; const viewport=window.cardCanvas.getViewport(); const graph=window.cardCanvas.getNodeBounds('content-width'); return {width:box.width/viewport.zoom,base,measured:graph.width}; })()`);
  assert.ok(contentWidth.width > contentWidth.base && contentWidth.width <= 2 * contentWidth.base + 1, `Content width must use the design bounds: ${JSON.stringify(contentWidth)}`);
  assert.ok(Math.abs(contentWidth.width-contentWidth.measured)<1, 'Canvas geometry must use the measured width.');
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  const settledWidth = await evaluate("document.querySelector('[data-node-id=content-width]').offsetWidth");
  assert.ok(Math.abs(settledWidth-contentWidth.width)<1, 'Intrinsic width must settle without a resize loop.');
  const countBeforeDestroy = await evaluate('window.overflowEvents.length');
  await evaluate('window.cardCanvas.destroy()');
  await evaluate("document.fonts.dispatchEvent(new Event('loadingdone'))");
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  assert.equal(await evaluate('window.overflowEvents.length'), countBeforeDestroy, 'Destroy must stop pending and future advisories.');
  const failures = []; const fixedOverflow = [];
  for (const [expected, list] of [['full', full], ['overview', overview]]) for (const item of list) {
    assert.equal(item.detail, expected); assert.equal(item.visibility, 'visible'); assert.match(item.aria, /Đồng bộ đơn hàng/);
    const { node, title } = item;
    assert.notEqual(item.textOverflow, 'ellipsis'); assert.ok(parseFloat(item.fontSize) >= 12, `${item.id} must retain a readable CSS font size`);
    const fixed = item.id.endsWith('-fixed'); const shape = item.id.split('-')[0];
    const issues = [];
    if (!(title.left >= node.left - 1 && title.right <= node.right + 1 && title.top >= node.top - 1 && title.bottom <= node.bottom + 1)) issues.push('outside bounding box');
    const cx = (node.left + node.right) / 2, cy = (node.top + node.bottom) / 2, rx = (node.right - node.left) / 2, ry = (node.bottom - node.top) / 2;
    const inside = (x, y) => shape === 'diamond' ? Math.abs(x - cx) / rx + Math.abs(y - cy) / ry <= 1.02 : shape === 'ellipse' ? ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.02 : shape === 'stadium' ? (Math.abs(x - cx) <= rx - ry || ((Math.max(0, Math.abs(x - cx) - (rx - ry)) / ry) ** 2 + ((y - cy) / ry) ** 2 <= 1.02)) : true;
    if (item.lines.some(line => ![[line.left,line.top],[line.right,line.top],[line.left,line.bottom],[line.right,line.bottom]].every(([x,y]) => inside(x,y)))) issues.push('crosses shape outline');
    if (issues.length) (fixed ? fixedOverflow : failures).push(`${item.id} ${expected}: ${issues.join(', ')}`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
  console.log(`Chromium node-card regression passed for auto-sized cards; readable fixed-size overflow observed: ${fixedOverflow.join('; ') || 'none in this fixture'}.`);
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
