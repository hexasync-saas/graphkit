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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-composition-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    window.compositionCanvas = createWorkflowCanvas(document.querySelector('#canvas'), {
      nodes: [{ id: 'a', label: 'Alpha', position: { x: 30, y: 40 } }, { id: 'b', label: 'Beta', position: { x: 330, y: 80 } }],
      edges: [{ id: 'ab', source: 'a', target: 'b' }]
    }, { status: { initial: { loading: false, layoutPending: false, firstLayoutComplete: true, layoutFailure: 'fallback' }, onRetry() {}, onError(error) { throw error; } } });
  `, resolveDir: root, sourcefile: 'composition-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/composition-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/composition-fixture.css"><style>#canvas{width:900px;height:500px}</style></head><body><div id="canvas"></div><script type="module" src="/composition-fixture.js"></script></body></html>'));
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
  if (!target) throw new Error('Composition fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.compositionCanvas && document.querySelector('[data-node-id=a]') && document.querySelector('.graphkit-minimap'))"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Composition fixture did not finish loading.');
  await evaluate("window.compositionCanvas.setViewport({x: 20, y: 30, zoom: 1.2}); document.querySelector('[data-node-id=a]').focus()");
  const before = await evaluate('({graph: window.compositionCanvas.getSnapshot(), viewport: window.compositionCanvas.getViewport()})');
  await evaluate("window.compositionCanvas.setComposition({controls:{visible:false}, minimap:{visible:false}, legend:{visible:false}})");
  assert.equal(await evaluate("Boolean(document.querySelector('.graphkit-minimap'))"), false);
  assert.equal(await evaluate("Boolean(document.querySelector('.graphkit-legend'))"), false);
  assert.equal(await evaluate("Boolean(document.querySelector('button[aria-label=\"Zoom in\"]'))"), false);
  assert.equal(await evaluate('document.activeElement?.dataset.nodeId'), 'a');
  assert.deepEqual(await evaluate('({graph: window.compositionCanvas.getSnapshot(), viewport: window.compositionCanvas.getViewport()})'), before);
  await evaluate(`window.compositionCanvas.setComposition({
    controls:{visible:true,placement:{horizontal:'left',vertical:'top',x:12,y:14}},
    minimap:{visible:true,placement:{horizontal:'left',vertical:'bottom',x:21,y:23}},
    legend:{visible:true,placement:{horizontal:'right',vertical:'top',x:31,y:33}},
    labels:{canvas:'Sơ đồ',nodes:'Các bước',connections:'Liên kết',legend:'Chú giải',zoomIn:'Phóng to'},
    background:{pattern:'dots',spacing:24,offset:{x:3,y:4}}
  })`);
  const visible = await evaluate(`(() => {
    const root=document.querySelector('.graphkit-canvas'); const control=root.querySelector('button[aria-label="Phóng to"]').parentElement;
    const minimap=root.querySelector('.graphkit-minimap').parentElement; const legend=root.querySelector('.graphkit-legend').parentElement;
    const pos = e => ({left:e.style.left,right:e.style.right,top:e.style.top,bottom:e.style.bottom});
    return {canvas:root.getAttribute('aria-label'),nodes:root.querySelector('[data-workflow-scene]').getAttribute('aria-label'), control:pos(control), minimap:pos(minimap), legend:pos(legend), background:root.querySelector('[data-workflow-background]').dataset.workflowBackground, transform:root.querySelector('[data-workflow-background] pattern').getAttribute('patternTransform')};
  })()`);
  assert.equal(visible.canvas, 'Sơ đồ'); assert.equal(visible.nodes, 'Các bước');
  assert.deepEqual(visible.control, {left:'12px',right:'',top:'14px',bottom:''});
  assert.deepEqual(visible.minimap, {left:'21px',right:'',top:'',bottom:'23px'});
  assert.deepEqual(visible.legend, {left:'',right:'31px',top:'33px',bottom:''});
  assert.equal(visible.background, 'dots'); assert.match(visible.transform, /translate\(20 30\) scale\(1\.2\) translate\(3 4\)/);
  assert.equal(await evaluate('document.activeElement?.dataset.nodeId'), 'a');
  assert.deepEqual(await evaluate('({graph: window.compositionCanvas.getSnapshot(), viewport: window.compositionCanvas.getViewport()})'), before);
  await evaluate("document.querySelector('button[aria-label=\"Phóng to\"]').focus(); window.compositionCanvas.setComposition({controls:{placement:{x:13}}})");
  assert.equal(await evaluate("document.activeElement?.getAttribute('aria-label')"), 'Phóng to', 'Repositioning a visible control must preserve focus.');
  await evaluate("window.compositionCanvas.setComposition({controls:{visible:false}})");
  assert.equal(await evaluate("document.activeElement?.classList.contains('graphkit-canvas')"), true, 'Hiding the focused control must return focus to the canvas.');
  await evaluate("window.compositionCanvas.setComposition({controls:{visible:true}})");
  await evaluate("document.querySelector('.graphkit-minimap').focus(); window.compositionCanvas.setComposition({minimap:{visible:false}})");
  assert.equal(await evaluate("document.activeElement?.classList.contains('graphkit-canvas')"), true, 'Hiding the focused minimap must return focus to the canvas.');
  await evaluate("window.compositionCanvas.setComposition({minimap:{visible:true}}); document.querySelector('button[aria-label=\"Chú giải\"]').click(); document.querySelector('.graphkit-legend button').focus(); window.compositionCanvas.setComposition({legend:{visible:false}})");
  assert.equal(await evaluate("document.activeElement?.classList.contains('graphkit-canvas')"), true, 'Hiding a focused legend must return focus to the canvas.');
  await evaluate("window.compositionCanvas.setComposition({legend:{visible:true}})");
  await evaluate("document.querySelector('[data-node-id=a]').focus()");
  await evaluate('window.compositionCanvas.setHelpOpen(true)');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-workflow-shortcuts] [role=dialog]')?.contains(document.activeElement))"), true);
  await evaluate('window.compositionCanvas.setComposition({controls:{visible:false}, minimap:{visible:false}, legend:{visible:false}})');
  await evaluate('window.compositionCanvas.setComposition({controls:{visible:true}, minimap:{visible:true}, legend:{visible:true}})');
  await evaluate('(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); })()');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-workflow-shortcuts] [role=dialog]')?.contains(document.activeElement))"), true, 'Composition changes must not steal modal focus.');
  assert.equal(await evaluate("document.querySelector('button[aria-label=\"Phóng to\"]').parentElement.hasAttribute('inert')"), true, 'Reattached controls must remain inert during the modal.');
  await evaluate('window.compositionCanvas.setHelpOpen(false)');
  assert.equal(await evaluate("document.querySelector('button[aria-label=\"Phóng to\"]').parentElement.hasAttribute('inert')"), false, 'Modal close must restore controls.');
  assert.deepEqual(await evaluate('({graph: window.compositionCanvas.getSnapshot(), viewport: window.compositionCanvas.getViewport()})'), before);
  await evaluate("window.compositionCanvas.trace('a', { direction: 'out', depth: 1 }); document.querySelector('[data-trace-direction=out]').focus()");
  assert.equal(await evaluate("document.querySelector('[data-node-id=b]').dataset.traced"), 'true');
  await evaluate('window.compositionCanvas.setComposition({trace:{visible:false}})');
  assert.equal(await evaluate("document.querySelector('[data-workflow-trace]').parentElement.hidden"), true);
  assert.equal(await evaluate("document.activeElement?.classList.contains('graphkit-canvas')"), true, 'Hiding a focused trace control must return focus to the canvas.');
  assert.equal(await evaluate("document.querySelector('[data-node-id=b]').dataset.traced"), 'true', 'Hiding trace controls must not clear the trace.');
  await evaluate('window.compositionCanvas.setComposition({trace:{visible:true}})');
  assert.equal(await evaluate("document.querySelector('[data-workflow-trace]').parentElement.hidden"), false);
  assert.equal(await evaluate("document.querySelector('[data-node-id=b]').dataset.traced"), 'true');
  await evaluate('window.compositionCanvas.setFindOpen(true)');
  assert.equal(await evaluate("document.activeElement?.matches('[data-workflow-find] input')"), true);
  await evaluate('window.compositionCanvas.setComposition({find:{visible:false}})');
  assert.equal(await evaluate("document.querySelector('[data-workflow-find]').parentElement.hidden"), true);
  assert.equal(await evaluate('document.activeElement === document.body'), false, 'Hiding find must leave focus in a meaningful location.');
  assert.equal(await evaluate('window.compositionCanvas.setFindOpen(true)'), false);
  await evaluate('window.compositionCanvas.setComposition({find:{visible:true}})');
  assert.equal(await evaluate('window.compositionCanvas.setFindOpen(true)'), true);
  await evaluate('window.compositionCanvas.setFindOpen(false)');
  await evaluate('window.compositionCanvas.setHelpOpen(true)');
  await evaluate('window.compositionCanvas.setComposition({help:{visible:false}})');
  assert.equal(await evaluate("document.querySelector('[data-workflow-shortcuts]').hidden"), true);
  assert.equal(await evaluate('document.activeElement === document.body'), false, 'Hiding help must restore focus.');
  assert.equal(await evaluate('window.compositionCanvas.setHelpOpen(true)'), false);
  await evaluate('window.compositionCanvas.setComposition({help:{visible:true}})');
  assert.equal(await evaluate('window.compositionCanvas.setHelpOpen(true)'), true);
  await evaluate('window.compositionCanvas.setHelpOpen(false)');
  await evaluate("document.querySelector('[data-workflow-canvas-status] button').focus(); window.compositionCanvas.setComposition({status:{visible:false}})");
  assert.equal(await evaluate("document.querySelector('[data-workflow-canvas-status]').parentElement.hidden"), true);
  assert.equal(await evaluate("document.activeElement?.classList.contains('graphkit-canvas')"), true, 'Hiding focused status must return focus to the canvas.');
  await evaluate('window.compositionCanvas.setComposition({status:{visible:true}})');
  assert.equal(await evaluate("document.querySelector('[data-workflow-canvas-status]').parentElement.hidden"), false);
  assert.equal(await evaluate("document.querySelector('[data-node-id=b]').dataset.traced"), 'true', 'Other visibility changes must preserve the active trace.');
  assert.deepEqual(await evaluate('({graph: window.compositionCanvas.getSnapshot(), viewport: window.compositionCanvas.getViewport()})'), before);
  await evaluate('window.compositionCanvas.destroy()');
  console.log('Chromium composition regression passed: placement, labels, background, all part visibility, trace persistence, focus, graph, viewport and modal isolation.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
