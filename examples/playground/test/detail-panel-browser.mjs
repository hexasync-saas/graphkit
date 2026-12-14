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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-panel-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    const graph = { nodes: [{ id:'a', label:'Alpha', position:{x:40,y:50}, data:{value:'initial'} }, { id:'b', label:'Beta', position:{x:340,y:50} }], edges:[] };
    window.panelRequests = []; window.panelMounts = 0; window.panelUpdates = 0; window.panelDestroys = 0;
    const mount = (container, node) => {
      window.panelMounts++; const field = document.createElement('output'); field.dataset.hostPanelValue = ''; container.append(field);
      const update = next => { window.panelUpdates++; field.textContent = next.label + ': ' + (next.data?.value ?? ''); };
      update(node); return { update, destroy() { window.panelDestroys++; field.remove(); } };
    };
    window.openCanvas = createWorkflowCanvas(document.querySelector('#open'), graph, { panel: { mount, focusOnOpen:true } });
    window.controlledCanvas = createWorkflowCanvas(document.querySelector('#controlled'), graph, { panel: { mount, controlled:true, focusOnOpen:true, onNodeChange: node => window.panelRequests.push(node?.id ?? null) } });
  `, resolveDir: root, sourcefile: 'panel-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/panel-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent' });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html data-theme="light"><head><link rel="stylesheet" href="/panel-fixture.css"><style>#open,#controlled{width:800px;height:360px}</style></head><body><div id="open"></div><div id="controlled"></div><script type="module" src="/panel-fixture.js"></script></body></html>'));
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
  if (!target) throw new Error('Detail panel fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.openCanvas && window.controlledCanvas && document.querySelector('#open [data-node-id=a]'))"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Panel fixture did not finish loading.');
  const key = async (name, code, windowsVirtualKeyCode) => { await call('Input.dispatchKeyEvent', { type:'keyDown', key:name, code, windowsVirtualKeyCode }); await call('Input.dispatchKeyEvent', { type:'keyUp', key:name, code, windowsVirtualKeyCode }); };
  await evaluate("document.querySelector('#open [data-node-id=a]').focus()"); await key('Enter', 'Enter', 13);
  assert.equal(await evaluate("document.querySelector('#open [data-workflow-detail-panel]').hidden"), false);
  assert.equal(await evaluate("document.querySelector('#open [data-workflow-detail-content]').textContent"), 'Alpha: initial');
  assert.equal(await evaluate("document.activeElement?.getAttribute('aria-label')"), 'Details', 'Without a form control, focus goes to the panel itself.');
  assert.equal(await evaluate("document.activeElement?.matches('#open [data-workflow-detail-panel]')"), true);
  await evaluate("window.openCanvas.graphState.updateNode('a', {label:'Updated', data:{value:'changed'}})");
  assert.equal(await evaluate("document.querySelector('#open [data-workflow-detail-content]').textContent"), 'Updated: changed');
  assert.equal(await evaluate('window.panelMounts'), 1); assert.ok(await evaluate('window.panelUpdates') >= 2);
  await key('Escape', 'Escape', 27);
  assert.equal(await evaluate("document.querySelector('#open [data-workflow-detail-panel]').hidden"), true);
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'a');
  await key('Enter', 'Enter', 13);
  await evaluate("document.querySelector('#open [data-workflow-detail-panel] button').click()");
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'a', 'Close button must restore focus.');
  await key('Enter', 'Enter', 13);
  await evaluate("window.openCanvas.graphState.removeNode('a')");
  assert.equal(await evaluate("document.querySelector('#open [data-workflow-detail-panel]').hidden"), true);
  const removalLostFocus = await evaluate('document.activeElement === document.body');
  await evaluate("document.querySelector('#controlled [data-node-id=a]').focus()"); await key('Enter', 'Enter', 13);
  assert.deepEqual(await evaluate('window.panelRequests'), ['a']);
  assert.equal(await evaluate("document.querySelector('#controlled [data-workflow-detail-panel]').hidden"), true, 'Controlled request must wait for the host.');
  await evaluate("window.controlledCanvas.syncPanel('a')");
  assert.equal(await evaluate("document.querySelector('#controlled [data-workflow-detail-panel]').hidden"), false);
  await key('Escape', 'Escape', 27);
  assert.deepEqual(await evaluate('window.panelRequests'), ['a', null]);
  assert.equal(await evaluate("document.querySelector('#controlled [data-workflow-detail-panel]').hidden"), false, 'Controlled close must wait for the host.');
  await evaluate('window.controlledCanvas.syncPanel(null)');
  assert.equal(await evaluate("document.querySelector('#controlled [data-workflow-detail-panel]').hidden"), true);
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'a');
  for (const theme of ['light', 'dark']) {
    await evaluate(`document.documentElement.dataset.theme = '${theme}'; window.controlledCanvas.syncPanel('a')`);
    const style = await evaluate("(() => { const panel=document.querySelector('#controlled [data-workflow-detail-panel]'); const s=getComputedStyle(panel); return {text:s.color,background:s.backgroundColor}; })()");
    assert.ok(style.text && style.background && style.background !== 'rgba(0, 0, 0, 0)', `${theme} panel needs resolved text and background colors.`);
    await evaluate('window.controlledCanvas.syncPanel(null)');
  }
  assert.equal(removalLostFocus, false, 'Removing the panel node must not drop focus on the document body.');
  // Below 1024px the panel is a fullscreen modal; from 1024px it sits beside the canvas, inside the host.
  for (const width of [800, 1280]) {
  await call('Emulation.setDeviceMetricsOverride',{width,height:400,deviceScaleFactor:1,mobile:false});
  const narrow=await evaluate(`(async()=>{
    const host=document.querySelector('#controlled');host.style.width='240px';host.style.height='200px';window.controlledCanvas.syncPanel('a');
    const content=host.querySelector('[data-workflow-detail-content]');const long=document.createElement('div');long.style.height='400px';const last=document.createElement('button');last.textContent='Last action';last.style.marginTop='350px';long.append(last);content.append(long);
    await new Promise(resolve=>requestAnimationFrame(resolve));const root=host.querySelector('.graphkit-canvas');const panel=host.querySelector('[data-workflow-detail-panel]');const scroll=content;last.focus();const a=${width<1024}?{left:0,top:0,right:window.innerWidth,bottom:window.innerHeight}:host.getBoundingClientRect(),b=scroll.getBoundingClientRect(),c=last.getBoundingClientRect();
    const before=window.controlledCanvas.getViewport();const wheel=new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:20});last.dispatchEvent(wheel);const after=window.controlledCanvas.getViewport();
    return {inside:b.left>=a.left&&b.right<=a.right&&b.top>=a.top&&b.bottom<=a.bottom,lastVisible:c.top>=b.top&&c.bottom<=b.bottom,focused:document.activeElement===last,scrolls:scroll.scrollHeight>scroll.clientHeight,wheelNative:!wheel.defaultPrevented,viewportUnchanged:JSON.stringify(before)===JSON.stringify(after)};
  })()`);
  assert.deepEqual(narrow,{inside:true,lastVisible:true,focused:true,scrolls:true,wheelNative:true,viewportUnchanged:true},`Detail form must remain scrollable and focusable in a narrow canvas at ${width}px.`);
  await evaluate('window.controlledCanvas.syncPanel(null)');
  }
  await evaluate('window.openCanvas.destroy(); window.controlledCanvas.destroy()');
  console.log('Chromium detail-panel regression passed: Enter, updates, Escape, close, removal, controlled host and light/dark rendering.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
