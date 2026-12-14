import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuildBuild, context } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-png-browser-'));
let build;
let chrome;
let socket;
let chromeError;
let imageServer;
try {
  build = await context({
    entryPoints: { main: join(root, 'demo/main.ts'), frameworks: join(root, 'demo/frameworks.ts'), 'node-editor': join(root, 'demo/node-editor.ts'), 'drop-editor': join(root, 'demo/drop-editor.ts'), connections: join(root, 'demo/connections.ts'), 'editor-actions': join(root, 'demo/editor-actions.ts'), 'clipboard-editor': join(root, 'demo/clipboard-editor.ts'), 'history-demo': join(root, 'demo/history-demo.ts'), whiteboard: join(root, 'demo/whiteboard.ts'), 'geometry-worker': join(root, 'demo/geometry-worker.ts'), layout: join(root, 'demo/layout.ts'), 'external-state': join(root, 'demo/external-state.ts'), parity: join(root, 'demo/parity.ts'), 'bitmap-fixture': join(root, 'test/bitmap-fixture.ts'), 'workflow-api': join(root, '../../packages/graphkit/src/index.ts') }, bundle: true, format: 'esm', outdir: join(root, 'demo/dist'), logLevel: 'silent',
    // A stale package dist must not mask defects in the source under review.
    alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts'), '@beehexa/graphkit/whiteboard-geometry-worker': join(root, '../../packages/graphkit/src/whiteboard-geometry-worker.ts') },
    define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  });
  await build.rebuild();
  const server = await build.serve({ servedir: join(root, 'demo'), host: '127.0.0.1', port: 0 });
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${server.port}/`], { stdio: 'ignore' });
  chrome.on('error', (error) => { chromeError = error; });
  const timeout = Date.now() + 15000;
  let port;
  while (!port && Date.now() < timeout) {
    if (chromeError) throw chromeError;
    if (chrome.exitCode !== null) throw new Error(`Chromium exited with code ${chrome.exitCode}.`);
    try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise((resolve) => setTimeout(resolve, 50)); }
  }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    target = pages.find((page) => page.type === 'page' && page.url.includes(`127.0.0.1:${server.port}`));
    if (!target) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!target) throw new Error('Chromium did not open the playground.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let next = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = (message) => {
      const response = JSON.parse(message.data);
      if (response.id !== id) return;
      clearTimeout(timer);
      socket.removeEventListener('message', onMessage);
      if (response.error) reject(new Error(response.error.message)); else resolve(response.result);
    };
    socket.addEventListener('message', onMessage);
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await call('Runtime.enable');
  socket.addEventListener('message', (message) => { const event = JSON.parse(message.data); if (event.method === 'Runtime.exceptionThrown') console.error('Browser exception:', event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text); });
  let ready = false;
  while (!ready && Date.now() < timeout) {
    try { ready = await evaluate("document.readyState === 'complete' && !!document.querySelector('#export')"); } catch { /* navigation is still replacing the execution context */ }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!ready) throw new Error('Playground did not finish loading.');
  // System theme follows operating-system changes through Beehexa tokens without remounting the graph.
  await evaluate("window.__themeTestNode = document.querySelector('[data-node-id=fetch]')");
  const chooseTheme = (value) => evaluate(`(() => { const select = document.querySelector('#theme'); select.value = ${JSON.stringify(value)}; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const surface = () => evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bh-color-surface-page').trim()");
  await chooseTheme('light'); const lightSurface = await surface();
  await chooseTheme('dark'); const darkSurface = await surface();
  assert.ok(lightSurface && darkSurface && lightSurface !== darkSurface, 'Beehexa light and dark surface tokens must differ.');
  await chooseTheme('system');
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  assert.equal(await surface(), darkSurface);
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  assert.equal(await surface(), lightSurface);
  assert.equal(await evaluate("document.querySelector('[data-node-id=fetch]') === window.__themeTestNode"), true);
  await chooseTheme('light'); await call('Emulation.setEmulatedMedia', { features: [] });
  // Exercise real Chromium hit-testing and pointer capture, including jump-edge reconnect controls.
  await call('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1400, deviceScaleFactor: 1, mobile: false });
  await new Promise((resolve) => setTimeout(resolve, 300)); // Wait for initial canvas measurement after resize.
  const handle = (node, kind) => `[data-node-id="${node}"] [data-handle-kind="${kind}"]`;
  const point = async (selector) => {
    const rect = await evaluate(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element) return null; const r = element.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height }; })()`);
    assert.ok(rect?.width && rect?.height, `Connection target is not visible: ${selector}`);
    return { x: rect.x, y: rect.y };
  };
  const clickAt = async (selector) => {
    const position = await point(selector);
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...position });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...position, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...position, button: 'left', clickCount: 1 });
    await new Promise((resolve) => setTimeout(resolve, 100));
  };
  const dragBetween = async (from, to) => {
    const start = await point(from); const end = await point(to);
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...start, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, button: 'left', buttons: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...end, button: 'left', buttons: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...end, button: 'left', clickCount: 1 });
    await new Promise((resolve) => setTimeout(resolve, 100));
  };
  const connectionStatus = () => evaluate("document.querySelector('#connection-status').textContent");
  const pressKey = async (key, code, windowsVirtualKeyCode) => {
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
  };
  const reloadMain = async () => {
    await call('Page.reload');
    for (let attempt = 0; attempt < 100; attempt++) {
      try { if (await evaluate(`(() => { const element = document.querySelector(${JSON.stringify(handle('fetch', 'source'))}); const rect = element?.getBoundingClientRect(); return !!(rect?.width && rect?.height); })()`)) return; } catch { /* Navigation is replacing the execution context. */ }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Canvas did not remount after reload.');
  };
  await clickAt(handle('fetch', 'source'));
  assert.match(await connectionStatus(), /compatible handle/i);
  await clickAt(handle('save', 'target'));
  assert.match(await connectionStatus(), /Connection fetch → save saved/);
  await clickAt(handle('fetch', 'source'));
  await pressKey('Escape', 'Escape', 27);
  assert.match(await connectionStatus(), /cancelled/i);
  const endpoint = '[data-reconnect-edge="workflow-edge-1"][data-reconnect-endpoint="target"]';
  await clickAt(endpoint);
  await clickAt(handle('transform', 'target'));
  assert.match(await connectionStatus(), /Reconnection fetch → transform saved/);
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(endpoint)}).length`), 1, 'Reconnection must preserve edge identity.');
  await reloadMain();
  await clickAt(handle('fetch', 'source'));
  await clickAt(handle('save', 'target'));
  await dragBetween(endpoint, handle('transform', 'target'));
  assert.match(await connectionStatus(), /Reconnection fetch → transform saved/);
  await dragBetween(handle('transform', 'source'), handle('fetch', 'target'));
  assert.match(await connectionStatus(), /Connection transform → fetch saved/);
  await evaluate(`document.querySelector(${JSON.stringify(handle('fetch', 'source'))}).focus()`);
  await pressKey('Enter', 'Enter', 13);
  assert.match(await connectionStatus(), /compatible handle/i);
  await pressKey('Escape', 'Escape', 27);
  assert.match(await connectionStatus(), /cancelled/i);
  // CDP touch events exercise the browser's pointer/touch path; this is not physical-device testing.
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const touchStart = await point(handle('save', 'source'));
  const touchEnd = await point(handle('fetch', 'target'));
  const edgeCountBeforeTouch = await evaluate("document.querySelectorAll('[data-reconnect-endpoint=target]').length");
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchStart, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: (touchStart.x + touchEnd.x) / 2, y: (touchStart.y + touchEnd.y) / 2, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...touchEnd, id: 1 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.match(await connectionStatus(), /Connection save → fetch saved/);
  assert.equal(await evaluate("document.querySelectorAll('[data-reconnect-endpoint=target]').length"), edgeCountBeforeTouch + 1, 'Touch connection adds one graph edge.');
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...touchStart, id: 2 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: (touchStart.x + touchEnd.x) / 2, y: (touchStart.y + touchEnd.y) / 2, id: 2 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.match(await connectionStatus(), /cancelled/i);
  assert.equal(await evaluate("document.querySelectorAll('[data-reconnect-endpoint=target]').length"), edgeCountBeforeTouch + 1, 'Cancelled touch must not add an edge.');
  await call('Emulation.setTouchEmulationEnabled', { enabled: false });
  // A new gesture after cancellation demonstrates that the cancelled touch session was cleaned up.
  await clickAt(handle('fetch', 'source'));
  assert.match(await connectionStatus(), /compatible handle/i);
  await pressKey('Escape', 'Escape', 27);
  assert.match(await connectionStatus(), /cancelled/i);
  await dragBetween(handle('fetch', 'source'), '[data-node-id="transform"]');
  assert.match(await connectionStatus(), /Connection fetch → transform saved/, 'Dropping on the node body connects through its target handle.');
  console.log('Connection browser regression passed: click and pointer connect, cancel, click and pointer reconnect, keyboard start and emulated touch connect/cancel.');
  // Reset to a known graph and verify selection, group drag and the resize controls in Chromium.
  await reloadMain();
  const node = (id) => `[data-node-id="${id}"]`;
  await clickAt(node('fetch'));
  const second = await point(node('transform'));
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...second });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...second, button: 'left', clickCount: 1, modifiers: 2 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...second, button: 'left', clickCount: 1, modifiers: 2 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.match(await evaluate("document.querySelector('#selection-status').textContent"), /Fetch orders.*Transform order/);
  const nodeLeft = (id) => evaluate(`document.querySelector(${JSON.stringify(node(id))}).getBoundingClientRect().left`);
  const groupBefore = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  const origin = await point(node('fetch'));
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...origin });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...origin, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: origin.x + 40, y: origin.y + 20, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: origin.x + 40, y: origin.y + 20, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const groupAfter = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  assert.ok(groupAfter.every((x, i) => Math.abs(x - groupBefore[i] - 40) < 1), `Selected group did not move together: ${groupBefore} → ${groupAfter}`);
  const resizeHandle = `[data-workflow-control-owner="fetch"] [data-resize-handle="e"]`;
  const nodeWidth = () => evaluate(`document.querySelector(${JSON.stringify(node('fetch'))}).getBoundingClientRect().width`);
  const edgePath = () => evaluate("document.querySelector('[data-edge-id=fetch-transform]').getAttribute('d')");
  const initialWidth = await nodeWidth(); const initialPath = await edgePath();
  let resizePoint = await point(resizeHandle);
  const resizeHit = await evaluate(`document.elementFromPoint(${resizePoint.x}, ${resizePoint.y})?.outerHTML`);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...resizePoint });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...resizePoint, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: resizePoint.x + 40, y: resizePoint.y, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: resizePoint.x + 40, y: resizePoint.y, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const resizedWidth = await nodeWidth();
  assert.ok(resizedWidth > initialWidth + 30, `Pointer resize did not increase width: ${initialWidth} → ${resizedWidth}; hit: ${resizeHit}; point: ${JSON.stringify(resizePoint)}`);
  assert.notEqual(await edgePath(), initialPath, 'Edge must reroute after resize.');
  await evaluate(`document.querySelector(${JSON.stringify(resizeHandle)}).focus()`);
  await pressKey('ArrowRight', 'ArrowRight', 39);
  assert.ok(await nodeWidth() > resizedWidth, 'Keyboard resize must change the selected node.');
  resizePoint = await point(resizeHandle);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...resizePoint });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...resizePoint, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: resizePoint.x + 150, y: resizePoint.y, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: resizePoint.x + 150, y: resizePoint.y, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(Math.abs(await nodeWidth() - 320) < 1, 'Resize must respect the demo maximum width.');
  const beforeCancel = await nodeWidth(); resizePoint = await point(resizeHandle);
  await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...resizePoint, id: 3 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: resizePoint.x - 60, y: resizePoint.y, id: 3 }] });
  await call('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(Math.abs(await nodeWidth() - beforeCancel) < 1, 'Cancelled touch resize must restore the original geometry.');
  await call('Emulation.setTouchEmulationEnabled', { enabled: false });
  // Alignment remains available from the keyboard; pointer guides appear only while dragging.
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32);
  await evaluate("document.querySelector('[data-node-id=transform]').focus()");
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 });
  assert.match(await evaluate("document.querySelector('#selection-status').textContent"), /Fetch orders.*Transform order/, 'Select two steps before alignment.');
  await evaluate("document.querySelector('#align-left').focus()");
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await call('Input.dispatchKeyEvent', { type: 'char', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  assert.equal(await evaluate("document.querySelector('#selection-status').textContent"), 'Selected steps aligned: left.');
  const aligned = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  assert.ok(Math.abs(aligned[0] - aligned[1]) < 1, 'Align left must align both selected nodes.');
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32);
  const guideStart = await point(node('fetch'));
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...guideStart });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...guideStart, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: guideStart.x, y: guideStart.y + 30, button: 'left', buttons: 1 });
  assert.ok(await evaluate("document.querySelectorAll('[data-alignment-guide]').length") > 0, 'Dragging near an aligned node must show a guide.');
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: guideStart.x, y: guideStart.y + 30, button: 'left', clickCount: 1 });
  assert.equal(await evaluate("document.querySelectorAll('[data-alignment-guide]').length"), 0, 'Alignment guides must disappear after the gesture.');
  console.log('Selection and resize browser regression passed: group movement, pointer and keyboard resize, routing, constraint and emulated touch cancellation.');
  // Verify host-owned grouping and full-graph persistence in a real browser.
  await reloadMain();
  await clickAt('#save-graph');
  await evaluate(`(() => { const key = 'graphkit-playground-graph'; const saved = JSON.parse(localStorage.getItem(key)); saved.graph.nodes.find(node => node.id === 'fetch').origin = [0.2, 0.2]; localStorage.setItem(key, JSON.stringify(saved)); })()`);
  await clickAt('#restore-graph');
  await clickAt(node('fetch'));
  const transformPoint = await point(node('transform'));
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...transformPoint });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...transformPoint, button: 'left', clickCount: 1, modifiers: 2 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...transformPoint, button: 'left', clickCount: 1, modifiers: 2 });
  const beforeGroup = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  await clickAt('#create-group');
  assert.match(await evaluate("document.querySelector('#group-status').textContent"), /Created Group 1/);
  const afterGroup = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  assert.ok(afterGroup.every((x, i) => Math.abs(x - beforeGroup[i]) < 1), `Grouping moved children: ${beforeGroup} → ${afterGroup}`);
  // A group cannot be reparented into itself; the rejected edit must preserve the graph.
  await clickAt('#save-graph');
  const beforeCycle = await evaluate("localStorage.getItem('graphkit-playground-graph')");
  await evaluate("document.querySelector('[data-node-id=group-1]').focus()");
  await pressKey('Enter', 'Enter', 13);
  await evaluate("document.querySelector('#target-group').value = 'group-1'");
  await clickAt('#reparent');
  assert.match(await evaluate("document.querySelector('#group-status').textContent"), /cycle/i);
  await clickAt('#save-graph');
  const afterCycle = await evaluate("localStorage.getItem('graphkit-playground-graph')");
  const structure = (text) => { const data = JSON.parse(text).graph; return { nodes: data.nodes.map(({id, parentId, position}) => ({id, parentId, position})), edges: data.edges }; };
  assert.deepEqual(structure(afterCycle), structure(beforeCycle), 'Rejected cycle must leave graph structure intact.');
  await clickAt(node('fetch'));
  const transformAgain = await point(node('transform'));
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...transformAgain });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...transformAgain, button: 'left', clickCount: 1, modifiers: 2 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...transformAgain, button: 'left', clickCount: 1, modifiers: 2 });
  await evaluate("document.querySelector('#target-group').value = ''");
  await clickAt('#reparent');
  assert.match(await evaluate("document.querySelector('#group-status').textContent"), /Moved selection to root/);
  const afterRoot = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  assert.ok(afterRoot.every((x, i) => Math.abs(x - beforeGroup[i]) < 1), 'Reparenting to root must preserve child positions.');
  await evaluate("document.querySelector('#target-group').value = 'group-1'");
  await clickAt('#reparent');
  assert.match(await evaluate("document.querySelector('#group-status').textContent"), /Moved selection into target group/);
  const afterReparent = await Promise.all([nodeLeft('fetch'), nodeLeft('transform')]);
  assert.ok(afterReparent.every((x, i) => Math.abs(x - beforeGroup[i]) < 1), 'Reparenting into a group must preserve child positions.');
  const togglePoint = await point('[data-group-toggle="group-1"]');
  const toggleHit = await evaluate(`document.elementFromPoint(${togglePoint.x}, ${togglePoint.y})?.outerHTML.slice(0, 300)`);
  await clickAt('[data-group-toggle="group-1"]');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false, `Collapsed children must be hidden; hit: ${toggleHit}; status: ${await evaluate("document.querySelector('#group-status').textContent")}`);
  await clickAt('#save-graph');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Graph saved/);
  await clickAt('#ungroup');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group-1]'))"), false);
  await clickAt('#restore-graph');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Graph restored/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group-1]'))"), true);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false, 'Restored group must remain collapsed.');
  await clickAt('[data-group-toggle="group-1"]');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true);
  await clickAt('#save-graph');
  await evaluate(`(() => { const key = 'graphkit-playground-graph'; const saved = JSON.parse(localStorage.getItem(key)); saved.graph.edges.push({ id: 'group-edge', source: 'group-1', target: 'save' }); localStorage.setItem(key, JSON.stringify(saved)); })()`);
  await clickAt('#restore-graph');
  await evaluate("document.querySelector('#target-group').value = 'group-1'");
  // F36 (ledger: planWorkflowUngroup): ungroup no longer leaves a connection dangling on the removed group with a
  // "still references" warning. Each endpoint on the group must be mapped explicitly to a step and handle; the edge keeps
  // its id and data. The full mapping flow (cancel, stale graph, self-loops) is covered by ungroup-mapping.browser.mjs.
  await clickAt('#ungroup');
  assert.equal(await evaluate("document.querySelector('#ungroup-mapping').hidden"), false, 'An edge on the group requires an endpoint mapping.');
  assert.match(await evaluate("document.querySelector('#ungroup-endpoint').textContent"), /Connection group-edge: choose its source step/);
  await evaluate("document.querySelector('#ungroup-node').value='fetch';document.querySelector('#ungroup-node').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#ungroup-handle').value='id:out'");
  await clickAt('#ungroup-next');
  assert.match(await evaluate("document.querySelector('#group-status').textContent"), /Group removed; its children and connections were retained/);
  await clickAt('#save-graph');
  assert.deepEqual(await evaluate(`(() => { const edge = JSON.parse(localStorage.getItem('graphkit-playground-graph')).graph.edges.find(edge => edge.id === 'group-edge'); return edge && { source: edge.source, sourceHandle: edge.sourceHandle, target: edge.target }; })()`), { source: 'fetch', sourceHandle: 'out', target: 'save' }, 'Ungroup retains the connection, remapped to the chosen step and handle.');
  assert.equal(await evaluate(`Object.hasOwn(JSON.parse(localStorage.getItem('graphkit-playground-graph')).graph.nodes.find(node => node.id === 'fetch'), 'width')`), false, 'Reparenting must not persist measured dimensions as explicit widths.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group-1]'))"), false);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true);
  console.log('Grouping browser regression passed: position preservation, reparent, collapse, host save/restore, expand and ungroup.');
  // Exercise host path controls and atomic insertion on a fresh graph.
  await reloadMain();
  await evaluate("document.querySelector('#edit-edge').value = 'fetch-transform'");
  await clickAt('#add-control-point');
  assert.match(await evaluate("document.querySelector('#path-status').textContent"), /Control point added/);
  const controlSelector = '[data-edge-control="fetch-transform"][data-control-index="0"]';
  assert.equal(await evaluate(`document.querySelectorAll(${JSON.stringify(controlSelector)}).length`), 1);
  const initialControl = await evaluate(`Number(document.querySelector(${JSON.stringify(controlSelector)}).getAttribute('cx'))`);
  await evaluate(`document.querySelector(${JSON.stringify(controlSelector)}).focus()`);
  await pressKey('ArrowRight', 'ArrowRight', 39);
  const movedControl = await evaluate(`Number(document.querySelector(${JSON.stringify(controlSelector)}).getAttribute('cx'))`);
  assert.equal(movedControl, initialControl + 1, 'Keyboard must move the edge control point.');
  const controlPoint = await point(controlSelector);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...controlPoint });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...controlPoint, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: controlPoint.x + 10, y: controlPoint.y + 10, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: controlPoint.x + 10, y: controlPoint.y + 10, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const draggedControl = await evaluate(`Number(document.querySelector(${JSON.stringify(controlSelector)}).getAttribute('cx'))`);
  assert.equal(draggedControl, movedControl + 10, 'Dragging must move the edge control point.');
  await clickAt('#save-graph');
  const savedPath = await evaluate(`JSON.parse(localStorage.getItem('graphkit-playground-graph')).graph.edges.find(edge => edge.id === 'fetch-transform').controlPoints`);
  assert.equal(savedPath[0].x, draggedControl);
  await clickAt('#insert-step');
  assert.match(await evaluate("document.querySelector('#path-status').textContent"), /Inserted Inserted step 1/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=inserted-1]'))"), true);
  await clickAt('#save-graph');
  const inserted = await evaluate(`JSON.parse(localStorage.getItem('graphkit-playground-graph')).graph`);
  const splitEdges = inserted.edges.filter((edge) => edge.id === 'fetch-transform' || edge.id === 'inserted-edge-1');
  assert.deepEqual(splitEdges.map(({ id, source, target }) => ({ id, source, target })), [
    { id: 'fetch-transform', source: 'fetch', target: 'inserted-1' },
    { id: 'inserted-edge-1', source: 'inserted-1', target: 'transform' },
  ]);
  assert.deepEqual(splitEdges.flatMap(edge => edge.controlPoints ?? []), savedPath, 'Splitting preserves the original control points exactly once.');
  await clickAt('#restore-graph');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=inserted-1]'))"), true, 'Saved insertion must restore.');
  console.log('Path editing browser regression passed: keyboard control point, full graph save/restore and atomic insertion.');
  // Restore the original graph for PNG expectations.
  await call('Page.reload');
  for (let i = 0; i < 100; i++) {
    try { if (await evaluate("document.readyState === 'complete' && document.querySelectorAll('[data-node-id]').length === 3")) break; } catch { /* Reload is replacing the execution context. */ }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const firstExport = await evaluate(`(async () => {
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    for (let i = 0; i < 100 && document.querySelectorAll('[data-node-id]').length !== 3; i++) await delay(50);
    if (document.querySelectorAll('[data-node-id]').length !== 3) throw new Error('Canvas did not mount');
    const originalCreate = URL.createObjectURL;
    window.__pngBrowserBlob = undefined;
    URL.createObjectURL = (blob) => { window.__pngBrowserBlob = blob; return originalCreate(blob); };
    HTMLAnchorElement.prototype.click = function () {};
    document.querySelector('#export').click();
    for (let i = 0; i < 200 && !document.querySelector('#status').textContent; i++) await delay(50);
    const status = document.querySelector('#status').textContent;
    if (!window.__pngBrowserBlob) throw new Error('No downloaded blob: ' + status);
    const bytes = new Uint8Array(await window.__pngBrowserBlob.arrayBuffer());
    const bitmap = await createImageBitmap(window.__pngBrowserBlob);
    const image = document.createElement('canvas'); image.width = bitmap.width; image.height = bitmap.height;
    const context = image.getContext('2d'); context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    const bands = [0, 0, 0];
    for (let y = 0; y < bitmap.height; y++) for (let x = 0; x < bitmap.width; x++) {
      const i = (y * bitmap.width + x) * 4;
      if (pixels[i + 3] && (pixels[i] < 180 || pixels[i + 1] < 180 || pixels[i + 2] < 180)) bands[Math.min(2, Math.floor(x * 3 / bitmap.width))]++;
    }
    const scene = document.querySelector('[data-workflow-scene]');
    const firstNode = document.querySelector('[data-node-id="fetch"]');
    const lastNode = document.querySelector('[data-node-id="save"]');
    const label = lastNode.querySelector('span');
    label.textContent = 'W'.repeat(160);
    const zoom = new DOMMatrix(getComputedStyle(scene).transform).a;
    const labelRect = label.getBoundingClientRect();
    const firstRect = firstNode.getBoundingClientRect();
    const nodeRect = lastNode.getBoundingClientRect();
    const overflow = (labelRect.right - nodeRect.right) / zoom;
    const requiredWidth = (labelRect.right - firstRect.left) / zoom * 2;
    return { status, signature: Array.from(bytes.slice(0, 8)), width: bitmap.width, height: bitmap.height, bands, overflow, requiredWidth };
  })()`);
  const longExport = await evaluate(`(async () => {
    document.querySelector('#status').textContent = '';
    window.__pngBrowserBlob = undefined;
    const longResult = new Promise((resolve, reject) => {
      const status = document.querySelector('#status');
      const timer = setTimeout(() => { observer.disconnect(); reject(new Error('Long-label export timed out')); }, 10000);
      const observer = new MutationObserver(() => {
        if (!status.textContent) return;
        clearTimeout(timer); observer.disconnect();
        if (!window.__pngBrowserBlob) reject(new Error('Long-label export failed: ' + status.textContent));
        else resolve(window.__pngBrowserBlob);
      });
      observer.observe(status, { childList: true, characterData: true, subtree: true });
      document.querySelector('#export').click();
    });
    const longBlob = await longResult;
    const longBitmap = await createImageBitmap(longBlob);
    const longImage = document.createElement('canvas'); longImage.width = longBitmap.width; longImage.height = longBitmap.height;
    const longContext = longImage.getContext('2d'); longContext.drawImage(longBitmap, 0, 0);
    const tailPixels = longContext.getImageData(Math.max(0, longBitmap.width - 240), 0, Math.min(160, longBitmap.width), longBitmap.height).data;
    let tailInk = 0;
    for (let i = 0; i < tailPixels.length; i += 4) if (tailPixels[i + 3] && (tailPixels[i] < 180 || tailPixels[i + 1] < 180 || tailPixels[i + 2] < 180)) tailInk++;
    return { type: longBlob.type, longWidth: longBitmap.width, tailInk };
  })()`);
  const failure = await evaluate(`(async () => {
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    document.querySelector('#status').textContent = '';
    HTMLCanvasElement.prototype.toBlob = function () { throw new Error('synthetic export failure'); };
    document.querySelector('#export').click();
    for (let i = 0; i < 200 && !document.querySelector('#status').textContent; i++) await delay(50);
    return document.querySelector('#status').textContent;
  })()`);
  const result = { ...firstExport, ...longExport, failure };

  assert.equal(result.type, 'image/png');
  assert.deepEqual(result.signature, [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.match(result.status, /^PNG exported/);
  assert.ok(result.width > 1000 && result.height > 100, `Unexpected PNG size ${result.width}×${result.height}`);
  assert.ok(result.bands.every((count) => count > 10), `Missing visible graph content: ${result.bands}`);
  assert.ok(result.overflow > 500, `Fixture label did not overflow: ${result.overflow}px`);
  assert.ok(result.longWidth >= result.requiredWidth, `PNG width ${result.longWidth}px cuts off the measured label span ${result.requiredWidth}px`);
  assert.ok(result.tailInk > 10, `Missing label pixels near the end of the PNG: ${result.tailInk}`);
  assert.match(result.failure, /Could not export PNG: synthetic export failure/);
  console.log(`PNG browser regression passed: ${result.width}×${result.height}; long label overflow ${result.overflow.toFixed(1)}px, PNG width ${result.longWidth}px and ${result.tailInk} tail pixels; error surfaced.`);
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/frameworks.html` });
  let frameworkReady = false;
  const frameworkDeadline = Date.now() + 15000;
  while (!frameworkReady && Date.now() < frameworkDeadline) {
    try { frameworkReady = await evaluate("document.readyState === 'complete' && document.querySelectorAll('[data-framework-card]').length === 3"); } catch { /* Navigation is still replacing the execution context. */ }
    if (!frameworkReady) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (!frameworkReady) throw new Error('The three framework cards did not mount.');
  const frameworks = await evaluate(`(async () => {
    const delay = () => new Promise((resolve) => setTimeout(resolve, 20));
    const read = () => Array.from(document.querySelectorAll('[data-framework-card]'), (card) => ({
      kind: card.dataset.frameworkCard, label: card.querySelector('[data-label]')?.textContent,
      count: card.querySelector('button')?.textContent,
    }));
    const waitFor = async (predicate, message) => {
      for (let i = 0; i < 250; i++) { if (predicate()) return; await delay(); }
      throw new Error(message + ': ' + JSON.stringify(read()));
    };
    const hostNames = ['javascript', 'vue', 'react'];
    const hosts = hostNames.map((name) => document.querySelector('#' + name + '-canvas'));
    const edgePath = (host) => host.querySelector('[data-framework-edge] path')?.getAttribute('d');
    const sourceHandle = (host) => host.querySelector('[data-node-id="start"] [data-framework-handle]');
    await waitFor(() => hosts.every((host) => edgePath(host) && host.querySelectorAll('[data-framework-handle]').length === 2), 'Custom edges and handles did not mount');
    const initial = read();
    const oldPaths = hosts.map(edgePath);
    const oldWidths = hosts.map((host) => sourceHandle(host).getBoundingClientRect().width);
    hosts.forEach((host) => sourceHandle(host).click());
    await waitFor(() => hosts.every((host, i) => sourceHandle(host).textContent === 'Wide port' && sourceHandle(host).getBoundingClientRect().width > oldWidths[i] && edgePath(host) !== oldPaths[i]), 'Handle resizing did not reroute every custom edge');
    const geometry = hosts.map((host, i) => {
      const scene = host.querySelector('[data-workflow-scene]');
      const zoom = new DOMMatrix(getComputedStyle(scene).transform).a;
      const sceneBox = scene.getBoundingClientRect();
      const handleBox = sourceHandle(host).closest('[data-handle-kind]').getBoundingClientRect();
      const path = edgePath(host);
      const [startX, startY] = path.startsWith('M') ? path.slice(1).split(' ')[0].split(',').map(Number) : [];
      if (!Number.isFinite(startX) || !Number.isFinite(startY)) throw new Error('Custom edge did not supply route coordinates: ' + path);
      return { kind: hostNames[i], widthBefore: oldWidths[i], widthAfter: sourceHandle(host).getBoundingClientRect().width, xError: Math.abs(startX - (handleBox.right - sceneBox.left) / zoom), yError: Math.abs(startY - ((handleBox.top + handleBox.bottom) / 2 - sceneBox.top) / zoom) };
    });
    const buttons = Array.from(document.querySelectorAll('[data-framework-card] button'));
    buttons[0].focus();
    buttons.forEach((button) => {
      button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }));
      button.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }));
      button.click();
    });
    await waitFor(() => read().length === 3 && read().every((card) => card.count === 'Count: 1'), 'Counters did not update');
    document.querySelector('#update').click();
    await waitFor(() => read().length === 3 && read().every((card) => card.label === 'Review order 1') && hosts.every((host) => host.querySelector('[data-edge-text]')?.textContent === 'Review link 1'), 'Node or edge labels did not update');
    const updated = read();
    const retainedFocus = document.activeElement === buttons[0];
    const selections = Array.from(document.querySelectorAll('[data-node-id="custom"]'), (node) => node.getAttribute('aria-selected'));
    document.querySelector('#unmount').click();
    await waitFor(() => document.querySelectorAll('[data-framework-card], [data-framework-edge], [data-framework-handle], .graphkit-canvas').length === 0 && !document.querySelector('#mount').disabled && document.querySelector('#status').textContent === 'All canvases unmounted.', 'Canvases did not unmount');
    const disabled = document.querySelector('#update').disabled && document.querySelector('#unmount').disabled && !document.querySelector('#mount').disabled;
    document.querySelector('#mount').click();
    await waitFor(() => read().length === 3 && hosts.every((host) => edgePath(host) && host.querySelectorAll('[data-framework-handle]').length === 2), 'Canvases, custom edges and handles did not remount');
    return { initial, updated, retainedFocus, selections, disabled, remounted: read(), geometry, resetHandles: hosts.map((host) => sourceHandle(host).textContent) };
  })()`);
  const expected = (label, count) => ['javascript', 'vue', 'react'].map((kind) => ({ kind, label, count }));
  assert.deepEqual(frameworks.initial, expected('Review order 0', 'Count: 0'));
  assert.deepEqual(frameworks.updated, expected('Review order 1', 'Count: 1'));
  assert.equal(frameworks.retainedFocus, true, 'An unrelated update must retain focus in custom content.');
  assert.deepEqual(frameworks.selections, ['false', 'false', 'false'], 'Using custom controls must not select or drag their nodes.');
  assert.equal(frameworks.disabled, true, 'Unmount should disable controls and enable remount.');
  assert.deepEqual(frameworks.remounted, expected('Review order 1', 'Count: 0'));
  assert.deepEqual(frameworks.resetHandles, ['Port', 'Port', 'Port']);
  for (const value of frameworks.geometry) {
    assert.ok(value.widthAfter > value.widthBefore, `${value.kind} handle did not resize`);
    assert.ok(value.xError < 1 && value.yError < 1, `${value.kind} edge does not start on its measured source handle: ${JSON.stringify(value)}`);
  }
  console.log('Framework browser regression passed: JavaScript, Vue and React custom nodes, edges and handle resize/routing, update and remount.');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/node-editor.html` });
  let editorReady = false;
  for (let i = 0; i < 100 && !editorReady; i++) { try { editorReady = await evaluate("Boolean(document.querySelector('[data-custom-node-content]') && document.querySelector('[data-edge-id=editor-sink]'))"); } catch { /* Navigating. */ } if (!editorReady) await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.ok(editorReady, 'Custom node editor did not load.');
  const sourceAnchor = () => evaluate(`(() => { const h=document.querySelector('[data-node-id=editor] [data-handle-kind=source]').getBoundingClientRect(); const scene=document.querySelector('[data-workflow-scene]').getBoundingClientRect(); const zoom=new DOMMatrix(getComputedStyle(document.querySelector('[data-workflow-scene]')).transform).a; const path=document.querySelector('[data-edge-id=editor-sink]').getAttribute('d'); const [x,y]=path.slice(1).split(' ')[0].split(',').map(Number); return {x,y,right:(h.right-scene.left)/zoom,bottom:(h.bottom-scene.top)/zoom}; })()`);
  const anchorBefore = await sourceAnchor();
  assert.ok(Math.abs(anchorBefore.x-anchorBefore.right)<1, `Initial edge must start at source handle: ${JSON.stringify(anchorBefore)}`);
  await evaluate("document.querySelector('#node-message').value = 'Approved order'");
  await clickAt('#update-data');
  assert.equal(await evaluate("document.querySelector('[data-custom-node-content]').textContent"), 'Approved order');
  await clickAt('#rotate-node');
  const anchorAfter = await sourceAnchor();
  assert.ok(Math.abs(anchorAfter.x-anchorAfter.right)<1, `Rotated handle must anchor the rerouted edge: ${JSON.stringify(anchorAfter)}`);
  assert.notEqual(anchorAfter.y, anchorBefore.y, 'Rotation must reposition the source handle.');
  assert.match(await evaluate("document.querySelector('[data-node-id=editor]').style.rotate"), /90deg/);
  await evaluate("document.querySelector('#decision').value = 'reject'"); await clickAt('#rotate-node');
  assert.match(await evaluate("document.querySelector('#node-status').textContent"), /cancelled/);
  assert.match(await evaluate("document.querySelector('[data-node-id=editor]').style.rotate"), /90deg/);
  await evaluate("document.querySelector('#decision').value = 'accept'"); await clickAt('#save-graph');
  await clickAt('#rotate-node'); assert.match(await evaluate("document.querySelector('[data-node-id=editor]').style.rotate"), /180deg/); await clickAt('#restore-graph');
  for (let i = 0; i < 100 && !/Graph restored/.test(await evaluate("document.querySelector('#node-status').textContent")); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(await evaluate("document.querySelector('[data-node-id=editor]').style.rotate"), /90deg/);
  const rotateStart = await point('[data-node-rotation-control] button');
  const rotateCenter = await evaluate(`(() => { const r=document.querySelector('[data-node-id=editor]').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...rotateStart });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...rotateStart, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rotateCenter.x + 100, y: rotateCenter.y - 100, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rotateCenter.x + 100, y: rotateCenter.y - 100, button: 'left', clickCount: 1 });
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.notEqual(parseFloat(await evaluate("document.querySelector('[data-node-id=editor]').style.rotate")), 90, 'Pointer drag must rotate continuously.');
  await clickAt('#undo'); assert.match(await evaluate("document.querySelector('[data-node-id=editor]').style.rotate"), /90deg/);
  await evaluate("window.__originalContent = document.querySelector('[data-custom-node-content]')");
  await clickAt('#send-panel');
  assert.equal(await evaluate("document.querySelector('#host-node [data-custom-node-content]') === window.__originalContent"), true, 'The same content must move into the host panel.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=editor]'))"), true, 'The node must remain on canvas while its content is in the panel.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-id=editor-sink]'))"), false, 'The connected edge must be hidden while content is in the panel.');
  await clickAt('#return-canvas');
  assert.equal(await evaluate("document.querySelector('[data-renderer-node=editor] [data-custom-node-content]') === window.__originalContent"), true, 'The same content must return to the canvas.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-id=editor-sink]'))"), true, 'The connected edge must return with the content.');
  assert.equal(await evaluate("document.querySelector('[data-custom-node-content]').textContent"), 'Approved order');
  await clickAt('#update-data');
  const wrapperAnchor = await sourceAnchor();
  assert.ok(Math.abs(wrapperAnchor.x-wrapperAnchor.right)<1, `Rotated wrapper edge must start at measured handle: ${JSON.stringify(wrapperAnchor)}`);
  console.log('Custom node browser regression passed: continuous rotation, host rejection, persistence, undo and measured handle routing.');
  await call('Page.enable');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/connections.html` });
  let plansReady = false;
  for (let i = 0; i < 100 && !plansReady; i++) { try { plansReady = await evaluate("Boolean(document.querySelector('[data-node-id=one]'))"); } catch { /* Navigating. */ } if (!plansReady) await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.ok(plansReady, 'Connection plans did not load.');
  const connectionPrompts = []; let connectionDialogError;
  const onConnectionDialog = (message) => {
    const event = JSON.parse(message.data); if (event.method !== 'Page.javascriptDialogOpening') return;
    connectionPrompts.push(event.params.message);
    void call('Page.handleJavaScriptDialog', { accept: true }).catch(error => { connectionDialogError = error; });
  };
  socket.addEventListener('message', onConnectionDialog);
  await clickAt('[data-node-id="one"]');
  const secondSource = await point('[data-node-id="two"]');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...secondSource });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...secondSource, button: 'left', clickCount: 1, modifiers: 2 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...secondSource, button: 'left', clickCount: 1, modifiers: 2 });
  await clickAt('#multi');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Created 2 connections/);
  await clickAt('#ghost');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Created a temporary endpoint/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-]').length"), 1);
  await clickAt('#delete');
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-]').length"), 0);
  await clickAt('#reset'); await clickAt('#proximity');
  const nearbySource = await point('[data-node-id="one"]');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...nearbySource });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...nearbySource, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: nearbySource.x + 250, y: nearbySource.y + 50, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: nearbySource.x + 250, y: nearbySource.y + 50, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Connected nearby nodes/);
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=nearby-]').length"), 1);
  await clickAt('#reset'); await clickAt('#ghost-on-drop'); await clickAt('#delete-on-drop');
  const emptyPoint = await evaluate(`(() => {const r=document.querySelector('#canvas .graphkit-canvas').getBoundingClientRect(); return {x:r.left+800,y:r.top+350};})()`);
  const gesture = async (from, to) => {
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...from });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...from, button: 'left', clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, button: 'left', buttons: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...to, button: 'left', buttons: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...to, button: 'left', clickCount: 1 });
    await new Promise((resolve) => setTimeout(resolve, 100));
  };
  await gesture(await point('[data-node-id="one"] [data-handle-kind="source"]'), emptyPoint);
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Created a temporary endpoint/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-]').length"), 1);
  for (const [decision, expected] of [['reject', /cancelled/], ['defer', /proposed/], ['accept', /endpoint removed/]]) {
    await evaluate(`document.querySelector('#decision').value = ${JSON.stringify(decision)}`);
    const ghostTarget = await evaluate(`(() => { for (const e of document.querySelectorAll('[data-reconnect-edge^="temporary-edge-"][data-reconnect-endpoint="target"]')) { const r=e.getBoundingClientRect(); const x=r.x+r.width/2, y=r.y+r.height/2; if (document.elementFromPoint(x,y)===e) return {x,y}; } return null; })()`);
    assert.ok(ghostTarget, 'Temporary target reconnect control must be reachable.');
    await gesture(ghostTarget, await point('[data-node-id="review"] [data-handle-kind="target"]'));
    assert.match(await evaluate("document.querySelector('#status').textContent"), expected);
    assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-]').length"), decision === 'accept' ? 0 : 1, `Reconnect ${decision} must preserve atomic ghost cleanup.`);
    assert.equal(await evaluate("document.querySelectorAll('[data-edge-id]').length"), 1, 'Reconnect must retain exactly one edge.');
  }
  await clickAt('#reset');
  await gesture(await point('[data-node-id="one"] [data-handle-kind="source"]'), emptyPoint);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-]').length"), 1);
  const reconnectPoint = await evaluate(`(() => { for (const e of document.querySelectorAll('[data-reconnect-edge^="temporary-edge-"]')) { const r=e.getBoundingClientRect(); const x=r.x+r.width/2, y=r.y+r.height/2; if (document.elementFromPoint(x,y)===e) return {x,y}; } return null; })()`);
  assert.ok(reconnectPoint, 'Temporary edge must have a reachable reconnect control.');
  await gesture(reconnectPoint, { x: emptyPoint.x + 140, y: emptyPoint.y - 120 });
  assert.equal(await evaluate("document.querySelector('#status').textContent"), 'Removed connection after confirmation.');
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-]').length"), 0, 'Removing the temporary connection must clean its ghost.');
  await evaluate("document.querySelector('#decision').value = 'reject'");
  await gesture(await point('[data-node-id="one"] [data-handle-kind="source"]'), emptyPoint);
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Temporary connection cancelled/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-], [data-edge-id^=temporary-edge-]').length"), 0, 'Rejected ghost must not mutate the graph.');
  await evaluate("document.querySelector('#decision').value = 'accept'");
  await gesture(await point('[data-node-id="one"] [data-handle-kind="source"]'), await point('[data-node-id="two"]'));
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-], [data-edge-id^=temporary-edge-]').length"), 0, 'Dropping onto a node body must not create a ghost.');
  const escapedSource = await point('[data-node-id="one"] [data-handle-kind="source"]');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...escapedSource });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...escapedSource, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...emptyPoint, button: 'left', buttons: 1 });
  await pressKey('Escape', 'Escape', 27);
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...emptyPoint, button: 'left', clickCount: 1 });
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=temporary-], [data-edge-id^=temporary-edge-]').length"), 0, 'Escaped gesture must not create a ghost.');
  await clickAt('#reset'); await clickAt('#multi-on-connect'); await clickAt('[data-node-id="two"]');
  assert.equal(await evaluate("document.querySelector('[data-node-id=one]').getAttribute('aria-selected')"), 'false');
  const multiFrom = await point('[data-node-id="one"] [data-handle-kind="source"]');
  const multiTo = await point('[data-node-id="review"] [data-handle-kind="target"]');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...multiFrom });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...multiFrom, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (multiFrom.x + multiTo.x) / 2, y: (multiFrom.y + multiTo.y) / 2, button: 'left', buttons: 1 });
  assert.equal(await evaluate("document.querySelectorAll('[data-multi-connection-preview]').length"), 2, 'Selected source and unselected starting source both need a preview.');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...multiTo, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...multiTo, button: 'left', clickCount: 1 });
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Connected 2 selected sources/);
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=multi-]').length"), 2);
  assert.equal(await evaluate("document.querySelectorAll('[data-multi-connection-preview]').length"), 0);
  await clickAt('#reset'); await clickAt('[data-node-id="two"]');
  await evaluate("document.querySelector('#decision').value = 'reject'");
  await gesture(await point('[data-node-id="one"] [data-handle-kind="source"]'), await point('[data-node-id="review"] [data-handle-kind="target"]'));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Multiple connection cancelled/);
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=multi-]').length"), 0, 'Host rejection must leave every edge uncommitted.');
  socket.removeEventListener('message', onConnectionDialog);
  if (connectionDialogError) throw connectionDialogError;
  assert.ok(connectionPrompts.some(message => /Remove nodes:/.test(message) && /Remove connections:/.test(message)), 'Removal must describe its complete selection.');
  assert.ok(connectionPrompts.some(message => /Reconnect/.test(message) && /Remove nodes:/.test(message)), 'Reconnection must describe ghost cleanup.');
  console.log('Connection plans browser regression passed: multi-connect, ghost gestures and cleanup, proximity.');

  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/drop-editor.html` });
  let dropReady = false;
  for (let i = 0; i < 100 && !dropReady; i++) { try { dropReady = await evaluate("Boolean(document.querySelector('[data-node-id=source] [data-handle-kind=source]'))"); } catch { /* Navigating. */ } if (!dropReady) await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.ok(dropReady, 'Connection drop editor did not load.');
  const fromDrop = await point('[data-node-id="source"] [data-handle-kind="source"]');
  const toDrop = await evaluate(`(() => { const r=document.querySelector('#canvas .graphkit-canvas').getBoundingClientRect(); return { x:r.left+400, y:r.top+500 }; })()`);
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...fromDrop });
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...fromDrop, button: 'left', clickCount: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: (fromDrop.x + toDrop.x) / 2, y: (fromDrop.y + toDrop.y) / 2, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...toDrop, button: 'left', buttons: 1 });
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...toDrop, button: 'left', clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Insert step completed/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=drop-step-]').length"), 1);
  await clickAt('[data-node-id^="drop-step-"]');
  const dropConfirmation = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.removeEventListener('message', listener); reject(new Error('Delete-and-reconnect confirmation did not appear.')); }, 10000);
    const listener = (message) => {
      const event = JSON.parse(message.data); if (event.method !== 'Page.javascriptDialogOpening') return;
      clearTimeout(timer); socket.removeEventListener('message', listener);
      call('Page.handleJavaScriptDialog', { accept: true }).then(() => resolve(event.params.message), reject);
    };
    socket.addEventListener('message', listener);
  });
  const [dropPrompt] = await Promise.all([dropConfirmation, clickAt('#delete-step')]);
  assert.match(dropPrompt, /Remove nodes:.*drop-step-/);
  assert.match(dropPrompt, /Remove connections:/);
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Delete and reconnect completed/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=drop-step-]').length"), 0);
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=reconnected-edge-]').length"), 1);
  for (const [decision, expected] of [['reject', /cancelled/], ['defer', /proposed/], ['accept', /completed/]]) {
    await evaluate(`document.querySelector('#decision').value = ${JSON.stringify(decision)}`);
    await evaluate("document.querySelector('#insert-step-keyboard').focus()");
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await call('Input.dispatchKeyEvent', { type: 'char', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.match(await evaluate("document.querySelector('#status').textContent"), expected);
    assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=drop-step-]').length"), decision === 'accept' ? 1 : 0, `Keyboard ${decision} must preserve the host decision.`);
  }
  console.log('Drop editor browser regression passed: pointer and keyboard insert and delete with reconnection.');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/editor-actions.html` });
  let actionsReady = false;
  for (let i = 0; i < 100 && !actionsReady; i++) { try { actionsReady = await evaluate("Boolean(document.querySelector('[data-node-id=source]'))"); } catch { /* Navigating. */ } if (!actionsReady) await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.ok(actionsReady, 'Editor actions demo did not load.');
  await evaluate("document.querySelector('[data-node-id=source]').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F10', code: 'F10', windowsVirtualKeyCode: 121, modifiers: 8 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F10', code: 'F10', windowsVirtualKeyCode: 121, modifiers: 8 });
  assert.equal(await evaluate("document.activeElement.textContent"), 'Describe target');
  await pressKey('Escape', 'Escape', 27);
  assert.equal(await evaluate("document.activeElement.dataset.nodeId"), 'source', 'Escape must restore menu trigger focus.');
  await clickAt('#show-menu'); await pressKey('Tab', 'Tab', 9);
  assert.equal(await evaluate("document.activeElement.id"), 'decision', 'Tab must continue from the menu trigger.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-workflow-editor-menu]'))"), false, 'Tab must close the context menu.');
  await clickAt('#add-step');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /External step added/);
  await evaluate("document.querySelector('#decision').value = 'reject'"); await clickAt('#add-step');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /cancelled/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 1, 'Rejected keyboard insertion must not change the graph.');
  await evaluate("document.querySelector('#decision').value = 'accept'");
  const externalDropPoint = await evaluate(`(() => { const r=document.querySelector('#canvas .graphkit-canvas').getBoundingClientRect(); return {x:r.left+500,y:r.top+400}; })()`);
  const externalData = { items: [{ mimeType: 'application/x-graphkit-node+json', data: JSON.stringify({ version: 1, type: 'step', data: { origin: 'drag' } }) }], dragOperationsMask: 1 };
  await call('Input.dispatchDragEvent', { type: 'dragEnter', ...externalDropPoint, data: externalData });
  await call('Input.dispatchDragEvent', { type: 'dragOver', ...externalDropPoint, data: externalData });
  await call('Input.dispatchDragEvent', { type: 'drop', ...externalDropPoint, data: externalData });
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /External step added/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 2);
  await call('Page.enable');
  await evaluate("document.querySelector('[data-node-id=source]').focus()"); await pressKey(' ', 'Space', 32);
  await evaluate("document.querySelector('[data-edge-hit=source-target]').focus()");
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 });
  assert.equal(await evaluate("document.querySelector('[data-node-id=source]').getAttribute('aria-selected')"), 'true');
  assert.equal(await evaluate("document.querySelector('[data-edge-hit=source-target]').getAttribute('aria-pressed')"), 'true', 'Ctrl+Enter must add edge to node selection.');
  await evaluate("document.querySelector('#menu-target').value = 'selection'"); await clickAt('#show-menu');
  const mixedDialog = new Promise((resolve, reject) => { const listener = (message) => { const event = JSON.parse(message.data); if (event.method !== 'Page.javascriptDialogOpening') return; socket.removeEventListener('message', listener); call('Page.handleJavaScriptDialog', { accept: false }).then(() => resolve(event.params.message), reject); }; socket.addEventListener('message', listener); });
  const mixedAction = evaluate("[...document.querySelectorAll('[data-workflow-editor-menu] [role=menuitem]')].find(item => item.textContent === 'Delete').click()");
  const [mixedPrompt] = await Promise.all([mixedDialog, mixedAction]);
  assert.match(mixedPrompt, /Delete 1 step\(s\) and 1 connection\(s\)/, 'Selection menu must include both the selected node and edge.');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Deletion cancelled/);
  await evaluate("document.querySelector('#menu-target').value = 'node'");
  for (const accept of [false, true]) {
    await clickAt('#show-menu');
    const dialogHandled = new Promise((resolve, reject) => {
      const listener = (message) => {
        const event = JSON.parse(message.data);
        if (event.method !== 'Page.javascriptDialogOpening') return;
        socket.removeEventListener('message', listener);
        call('Page.handleJavaScriptDialog', { accept }).then(resolve, reject);
      };
      socket.addEventListener('message', listener);
    });
    if (accept) await evaluate("document.querySelector('[data-node-id=source]').focus()");
    const action = evaluate("[...document.querySelectorAll('[data-workflow-editor-menu] [role=menuitem]')].find(item => item.textContent === 'Delete').click()");
    await Promise.all([action, dialogHandled]);
    assert.match(await evaluate("document.querySelector('#status').textContent"), accept ? /Deleted/ : /Deletion cancelled/);
    assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=source]'))"), !accept, 'Delete must honor the confirmation decision.');
    if (accept) assert.equal(await evaluate("document.activeElement !== document.body && document.activeElement.isConnected"), true, 'Deleting the focused node must restore focus to a connected control.');
  }
  console.log('Editor actions browser regression passed: keyboard menu focus, host decisions and typed external drop.');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/clipboard-editor.html` });
  let clipboardReady = false;
  for (let i = 0; i < 100 && !clipboardReady; i++) { try { clipboardReady = await evaluate("Boolean(document.querySelector('[data-node-id=group]'))"); } catch { /* Navigating. */ } if (!clipboardReady) await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.ok(clipboardReady, 'Clipboard editor did not load.');
  const clipboardStatus = () => evaluate("document.querySelector('#status').textContent");
  const waitClipboard = async (pattern) => { let value = ''; for (let i = 0; i < 100; i++) { value = await clipboardStatus(); if (pattern.test(value)) return value; await new Promise((resolve) => setTimeout(resolve, 50)); } throw new Error(`Clipboard status not reached: ${value}`); };
  const clipboardKey = async (key) => { const upper = key.toUpperCase(); await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code: `Key${upper}`, windowsVirtualKeyCode: upper.charCodeAt(0), modifiers: 2 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: `Key${upper}`, windowsVirtualKeyCode: upper.charCodeAt(0), modifiers: 2 }); };
  await evaluate("document.querySelector('[data-node-id=group]').focus()"); await pressKey(' ', 'Space', 32);
  await clipboardKey('c'); await waitClipboard(/Selection copied/);
  for (const [decision, expected] of [['reject', /cancelled/], ['defer', /proposed/]]) {
    await evaluate(`document.querySelector('#decision').value = ${JSON.stringify(decision)}`); await clickAt('#paste'); await waitClipboard(expected);
    assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group-copy]'))"), false, `Host ${decision} must not paste.`);
  }
  await evaluate("document.querySelector('#decision').value = 'accept'; document.querySelector('[data-node-id=group]').focus()");
  await clipboardKey('v'); await waitClipboard(/Selection pasted/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch-copy]') && document.querySelector('[data-node-id=save-copy]') && document.querySelector('[data-edge-id=fetch-save-copy]'))"), true, 'Paste must retain group children and internal edge.');
  await evaluate("document.querySelector('[data-node-id=group]').focus()"); await pressKey(' ', 'Space', 32);
  await clickAt('#cut'); await waitClipboard(/Cut cancelled/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group]'))"), true, 'Cut must honor confirmation.');
  await clickAt('#confirm-cut'); await evaluate("document.querySelector('#decision').value = 'reject'"); await clickAt('#cut'); await waitClipboard(/Cut cancelled/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group]'))"), true, 'Rejected cut must not delete.');
  await evaluate("document.querySelector('#decision').value = 'accept'; document.querySelector('[data-node-id=group]').focus()");
  await clipboardKey('x'); await waitClipboard(/Selection cut/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group]'))"), false, 'Confirmed cut must remove the selected group.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=group-copy]'))"), true, 'Cut must retain the pasted group.');
  // Start fresh so edge-only operations cannot inherit the group selection above.
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/clipboard-editor.html` });
  for (let i = 0; i < 100; i++) { try { if (await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-save]'))")) break; } catch { /* Navigating. */ } await new Promise((resolve) => setTimeout(resolve, 50)); }
  await evaluate("document.querySelector('[data-edge-hit=fetch-save]').focus()"); await pressKey('Enter', 'Enter', 13);
  assert.equal(await evaluate("document.querySelector('[data-edge-hit=fetch-save]').getAttribute('aria-pressed')"), 'true', 'Keyboard must select an edge.');
  await clickAt('#copy'); await waitClipboard(/Selection copied/); await clickAt('#paste'); await waitClipboard(/Selection pasted/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-id=fetch-save-copy]') && document.querySelector('[data-node-id=fetch]') && document.querySelector('[data-node-id=save]'))"), true, 'Edge-only paste must preserve endpoints and create an independent edge.');
  await evaluate("document.querySelector('[data-edge-hit=fetch-save]').dispatchEvent(new MouseEvent('click', {bubbles:true}))");
  assert.equal(await evaluate("document.querySelector('[data-edge-hit=fetch-save]').getAttribute('aria-pressed')"), 'true', 'Click must select an edge.');
  await clickAt('#confirm-cut'); await clickAt('#cut'); await waitClipboard(/Selection cut/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-id=fetch-save]'))"), false, 'Edge-only cut must remove the chosen edge.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]') && document.querySelector('[data-node-id=save]'))"), true, 'Edge-only cut must retain endpoint nodes.');
  await clickAt('#paste'); await waitClipboard(/Selection pasted/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-id=fetch-save-copy-2]'))"), true, 'Pasting a cut edge must use a collision-safe ID.');
  console.log('Clipboard browser regression passed: shortcuts, nested copy/paste, host decisions and confirmed cut.');

  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/history-demo.html` });
  let historyReady = false;
  for (let i = 0; i < 100 && !historyReady; i++) { try { historyReady = await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"); } catch { /* Navigating. */ } if (!historyReady) await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.ok(historyReady, 'History demo did not load.');
  await clickAt('#insert'); assert.match(await evaluate("document.querySelector('#status').textContent"), /Insert: committed/);
  await evaluate("document.querySelector('#decision').value = 'reject'"); await clickAt('#undo');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Undo: cancelled/); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=added-1]'))"), true);
  await evaluate("document.querySelector('#decision').value = 'defer'"); await clickAt('#undo');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Undo: proposed/); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=added-1]'))"), true);
  await evaluate("document.querySelector('#decision').value = 'accept'"); await clickAt('#undo');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Undo: committed/); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=added-1]'))"), false);
  await clickAt('#redo'); assert.match(await evaluate("document.querySelector('#status').textContent"), /Redo: committed/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=added-1]'))"), true);
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32);
  const historyPosition = await evaluate("document.querySelector('[data-node-id=fetch]').style.left");
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 8 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 8 });
  assert.notEqual(await evaluate("document.querySelector('[data-node-id=fetch]').style.left"), historyPosition, 'Shift+arrow must move the selected node.');
  await clickAt('#undo'); assert.match(await evaluate("document.querySelector('#status').textContent"), /Undo: committed/);
  assert.equal(await evaluate("document.querySelector('[data-node-id=fetch]').style.left"), historyPosition, 'Undo must restore the keyboard move.');
  assert.equal(await evaluate("document.querySelector('[data-node-id=fetch]').getAttribute('aria-selected')"), 'true', 'Undo must retain current selection.');
  const waitHistory = async (pattern) => { let value = ''; for (let i = 0; i < 100; i++) { value = await evaluate("document.querySelector('#status').textContent"); if (pattern.test(value)) return; await new Promise((resolve) => setTimeout(resolve, 50)); } throw new Error(`History status not reached: ${value}`); };
  await clickAt('#copy'); await waitHistory(/Selection copied/); await clickAt('#paste'); await waitHistory(/Paste: committed/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch-copy]'))"), true, 'History paste must create the copy.');
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch-copy]'))"), false, 'Undo must remove pasted nodes.');
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch-copy]'))"), true, 'Redo must restore pasted nodes.');
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32);
  await clickAt('#cut'); await waitHistory(/Cut: committed/); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false, 'Confirmed cut must delete the original.');
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true, 'Undo must restore the cut node.');
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false, 'Redo must cut the node again.');
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true);
  await evaluate("document.querySelector('[data-edge-hit=fetch-process]').focus()"); await pressKey('Enter', 'Enter', 13);
  await clickAt('#cut'); await waitHistory(/Cut: committed/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-process]'))"), false, 'History cut must remove selected edge.');
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-process]'))"), true, 'Undo must restore the cut edge.');
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-process]'))"), false, 'Redo must cut the edge again.');
  await clickAt('#paste'); await waitHistory(/Paste: committed/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-process-copy]'))"), true, 'History paste must restore the copied edge under a new ID.');
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-process-copy]'))"), false);
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-edge-hit=fetch-process-copy]'))"), true);
  await clickAt('#external'); await clickAt('#undo');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=added-1]'))"), true, 'External sync must prevent stale undo.');
  console.log('History browser regression passed: insert, host decisions, undo/redo and external sync.');

  // Exercise history integrations on a fresh graph to isolate each editing action.
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/history-demo.html` });
  for (let i = 0; i < 100; i++) { try { if (await evaluate("Boolean(document.querySelector('[data-node-id=fetch] [data-handle-kind=source]'))")) break; } catch { /* Navigating. */ } await new Promise((resolve) => setTimeout(resolve, 50)); }
  await clickAt('[data-node-id=fetch] [data-handle-kind=source]'); await clickAt('[data-node-id=process] [data-handle-kind=target]');
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=connection-]').length"), 1, 'Connection must be recorded by history.');
  await clickAt('#undo'); assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=connection-]').length"), 0);
  await clickAt('#redo'); assert.equal(await evaluate("document.querySelectorAll('[data-edge-id^=connection-]').length"), 1);
  for (const [decision, outcome] of [['reject', 'cancelled'], ['defer', 'proposed']]) {
    await evaluate(`document.querySelector('#decision').value = '${decision}'`); await clickAt('#add-external'); await waitHistory(new RegExp(`External drop: ${outcome}`));
    assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 0);
  }
  await evaluate("document.querySelector('#decision').value = 'accept'"); await clickAt('#add-external'); await waitHistory(/External drop: committed/);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 1);
  await clickAt('#undo'); assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 0);
  await clickAt('#redo'); assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 1);
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32);
  await evaluate("document.querySelector('[data-node-id=process]').focus()");
  await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 2 });
  const oldLeft = await evaluate("document.querySelector('[data-node-id=process]').style.left");
  await clickAt('#align'); await waitHistory(/Align: committed/); const alignedLeft = await evaluate("document.querySelector('[data-node-id=process]').style.left"); assert.notEqual(alignedLeft, oldLeft);
  await clickAt('#undo'); assert.equal(await evaluate("document.querySelector('[data-node-id=process]').style.left"), oldLeft);
  await clickAt('#redo'); assert.equal(await evaluate("document.querySelector('[data-node-id=process]').style.left"), alignedLeft);
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32);
  await clickAt('#group'); await waitHistory(/Group: committed/);
  const groupId = await evaluate("document.querySelector('[data-group-toggle]').dataset.groupToggle");
  await clickAt('#undo'); assert.equal(await evaluate(`Boolean(document.querySelector('[data-node-id="${groupId}"]'))`), false);
  await clickAt('#redo'); assert.equal(await evaluate(`Boolean(document.querySelector('[data-node-id="${groupId}"]'))`), true);
  await evaluate("document.querySelector('[data-node-id=process]').focus()"); await pressKey(' ', 'Space', 32);
  await clickAt('#reparent'); await waitHistory(/Reparent: committed/);
  await clickAt('#undo'); await waitHistory(/Undo: committed/); await clickAt('#redo'); await waitHistory(/Redo: committed/);
  await clickAt(`[data-group-toggle="${groupId}"]`); await waitHistory(/Group toggle: committed/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false, 'Collapse must hide grouped children.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=process]'))"), false, 'Collapse must also hide the node reparented after the group was created.');
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=process]'))"), true, 'Undo collapse must restore the reparented node.');
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false);
  await clickAt('#undo');
  await evaluate("document.querySelector('[data-node-id=fetch]').focus()"); await pressKey(' ', 'Space', 32); await clickAt('#confirm-cut'); await clickAt('#delete'); await waitHistory(/Delete: cancelled/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true);
  await clickAt('#confirm-cut'); await clickAt('#delete'); await waitHistory(/Delete: committed/);
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false);
  await clickAt('#undo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), true);
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"), false);
  console.log('History browser integrations passed: connection, drop, alignment, group, reparent, collapse and confirmed deletion.');

  // Whiteboard gestures use real pointer capture; keyboard controls provide an alternative.
  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/whiteboard.html` });
  let whiteboardReady = false;
  for (let i = 0; i < 100 && !whiteboardReady; i++) { try { whiteboardReady = await evaluate("Boolean(document.querySelector('[data-node-id=first]'))"); } catch { /* Navigating. */ } if (!whiteboardReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(whiteboardReady, 'Whiteboard demo did not load.');
  const selectWhiteboardTool = async value => evaluate(`document.querySelector('#tool').value = '${value}'; document.querySelector('#tool').dispatchEvent(new Event('change'))`);
  const canvasRect = await evaluate("(() => { const r = document.querySelector('.graphkit-canvas').getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; })()");
  assert.ok(canvasRect.width > 500 && canvasRect.height > 200, 'Whiteboard canvas is too small for pointer interaction.');
  await selectWhiteboardTool('rectangle');
  const startWhiteboard = {x:canvasRect.x + 300,y:canvasRect.y + 100};
  const endWhiteboard = {x:canvasRect.x + 400,y:canvasRect.y + 180};
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...startWhiteboard});
  await call('Input.dispatchMouseEvent', {type:'mousePressed', ...startWhiteboard, button:'left', clickCount:1});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...endWhiteboard, button:'left', buttons:1});
  await call('Input.dispatchMouseEvent', {type:'mouseReleased', ...endWhiteboard, button:'left', clickCount:1});
  for (let i = 0; i < 100 && !await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1]'))"); i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1] [data-whiteboard-shape=rectangle]'))"), true, 'Pointer drawing must render the rectangle.');
  await clickAt('#save'); await clickAt('#undo');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1]'))"), false, 'Undo must remove the annotation.');
  await clickAt('#redo'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1]'))"), true);
  await selectWhiteboardTool('erase');
  await evaluate("(() => { const node = document.querySelector('[data-node-id=annotation-1]'); const x = parseFloat(node.style.left), y = parseFloat(node.style.top); document.querySelector('#start-x').value = x + 10; document.querySelector('#start-y').value = y + 10; document.querySelector('#end-x').value = x + 30; document.querySelector('#end-y').value = y + 30; })()");
  await evaluate("document.querySelector('#confirm-erase').checked = false");
  await clickAt('#apply-coordinates'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1]'))"), true, 'Unconfirmed erase must retain annotation.');
  await evaluate("document.querySelector('#confirm-erase').checked = true"); await clickAt('#apply-coordinates');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1]'))"), false, `Confirmed keyboard erase must remove annotation: ${await evaluate("document.querySelector('#status').textContent")}`);
  await clickAt('#restore'); assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=annotation-1]'))"), true, 'Restore must recover the annotation.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id=first]'))"), true, 'Workflow node must remain.');
  await selectWhiteboardTool('freehand'); await clickAt('#apply-coordinates');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-whiteboard-shape=freehand]'))"), true, 'Keyboard control must create a freehand stroke.');
  await evaluate("document.querySelector('#path-points').value = '500, 250\\n530, 300\\n560, 250'");
  await clickAt('#apply-path');
  assert.equal(await evaluate("document.querySelectorAll('[data-whiteboard-shape=freehand]').length"), 2, 'Keyboard path input must create a multi-point stroke.');
  assert.equal(await evaluate("[...document.querySelectorAll('[data-whiteboard-shape=freehand] polyline')].at(-1).getAttribute('points')"), '0,0 30,50 60,0');
  await selectWhiteboardTool('lasso');
  await evaluate("document.querySelector('#start-x').value = 20; document.querySelector('#start-y').value = 50; document.querySelector('#end-x').value = 240; document.querySelector('#end-y').value = 160");
  await clickAt('#apply-coordinates');
  assert.equal(await evaluate("document.querySelector('[data-node-id=first]').getAttribute('aria-selected')"), 'true', 'Keyboard lasso must select the enclosed workflow node.');
  await selectWhiteboardTool('rectangle');
  const countBeforeCancel = await evaluate("document.querySelectorAll('[data-whiteboard-shape]').length");
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...startWhiteboard});
  await call('Input.dispatchMouseEvent', {type:'mousePressed', ...startWhiteboard, button:'left', clickCount:1});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...endWhiteboard, button:'left', buttons:1});
  await pressKey('Escape', 'Escape', 27);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased', ...endWhiteboard, button:'left', clickCount:1});
  assert.equal(await evaluate("document.querySelectorAll('[data-whiteboard-shape]').length"), countBeforeCancel, 'Escape must cancel the active drawing.');
  console.log('Whiteboard browser regression passed: pointer drawing, keyboard erase, confirmation, history and restore.');

  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/layout.html` });
  let layoutReady = false;
  for (let i = 0; i < 100 && !layoutReady; i++) { try { layoutReady = await evaluate("Boolean(document.querySelector('[data-node-id=fetch]'))"); } catch { /* Navigating. */ } if (!layoutReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(layoutReady, 'Layout demo did not load.');
  const nodePosition = id => evaluate(`(() => { const node = document.querySelector('[data-node-id="${id}"]'); return { x: parseFloat(node.style.left), y: parseFloat(node.style.top) }; })()`);
  const initialLayoutPosition = await nodePosition('fetch');
  const waitLayout = async pattern => { let message = ''; for (let i = 0; i < 150; i++) { message = await evaluate("document.querySelector('#status').textContent"); if (pattern.test(message)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw new Error(`Layout status not reached: ${message}`); };
  for (const algorithm of ['tree', 'layered', 'force']) {
    await evaluate(`document.querySelector('#algorithm').value = '${algorithm}'`); await clickAt('#run'); await waitLayout(/Layout committed/);
    assert.notDeepEqual(await nodePosition('fetch'), initialLayoutPosition, `${algorithm} must change the graph layout.`);
    await clickAt('#reset'); await waitLayout(/Reset committed/); assert.deepEqual(await nodePosition('fetch'), initialLayoutPosition);
  }
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await evaluate(`(() => { const node = document.querySelector('[data-node-id=fetch]'); window.__layoutFrames = []; window.__layoutObserver = new MutationObserver(() => window.__layoutFrames.push(node.style.left + ',' + node.style.top)); window.__layoutObserver.observe(node, { attributes: true, attributeFilter: ['style'] }); document.querySelector('#animate').checked = true; document.querySelector('#algorithm').value = 'layered'; })()`);
  await clickAt('#run'); await waitLayout(/Layout committed/);
  assert.ok(await evaluate('new Set(window.__layoutFrames).size > 1'), 'Animated layout must render intermediate node positions.');
  await evaluate("window.__layoutObserver.disconnect(); document.querySelector('#animate').checked = false");
  await clickAt('#reset'); await waitLayout(/Reset committed/);
  await call('Emulation.setEmulatedMedia', { features: [] });
  await evaluate("document.querySelector('#algorithm').value='layered'; document.querySelector('#direction').value='right'"); await clickAt('#run'); await waitLayout(/Layout committed/);
  assert.ok((await nodePosition('check')).x > (await nodePosition('fetch')).x, 'Right-directed layout must place the next node to the right.');
  await clickAt('#reset'); await evaluate("document.querySelector('#decision').value='reject'"); await clickAt('#run'); await waitLayout(/Layout cancelled/);
  assert.deepEqual(await nodePosition('fetch'), initialLayoutPosition, 'Rejected layout must not change the graph.');
  console.log('Layout browser regression passed: tree, layered, force, direction, reset and rejection.');

  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/external-state.html` });
  let sharedReady = false;
  for (let i=0;i<100 && !sharedReady;i++) { try { sharedReady = await evaluate("Boolean(document.querySelector('#canvas-a [data-node-id=start]') && document.querySelector('#canvas-b [data-node-id=start]'))"); } catch { /* Navigating. */ } if (!sharedReady) await new Promise(resolve=>setTimeout(resolve,50)); }
  assert.ok(sharedReady, 'Shared-state playground did not load.');
  const waitShared = async (selector, expected) => { let value=''; for(let i=0;i<100;i++){value=await evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`);if(value.includes(expected))return;await new Promise(resolve=>setTimeout(resolve,50));}throw new Error(`Expected ${expected}; got ${value}`); };
  await evaluate("document.querySelector('#label-a').value = 'Order A'"); await clickAt('#apply-a');
  await waitShared('#canvas-b [data-node-id=start]', 'Order A'); await waitShared('#computed', 'Order A');
  await clickAt('#connection'); await evaluate("document.querySelector('#label-b').value = 'Offline B'"); await clickAt('#apply-b');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Offline; 1 queued/);
  assert.match(await evaluate("document.querySelector('#canvas-a [data-node-id=start]').textContent"), /Order A/);
  await clickAt('#connection'); await waitShared('#canvas-a [data-node-id=start]', 'Offline B'); await waitShared('#computed', 'Offline B');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Online; 0 queued/);
  console.log('Shared-state browser regression passed: local update, computation, offline queue and reconnect.');

  await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/parity.html` });
  let parityReady = false;
  for(let i=0;i<100 && !parityReady;i++){try{parityReady=await evaluate("Boolean(document.querySelector('[data-node-id=source] [data-workflow-node-card]'))");}catch{/* Navigating. */}if(!parityReady)await new Promise(resolve=>setTimeout(resolve,50));}
  assert.ok(parityReady, 'Canvas presentation demo did not load.');
  assert.match(await evaluate("document.querySelector('[data-node-id=source]').getAttribute('aria-label')"), /Fetch updated orders/);
  assert.match(await evaluate("document.querySelector('[data-edge-hit=source-save]').getAttribute('aria-label')"), /context.*unfinished|unfinished.*context/i);
  await clickAt('#overview'); assert.equal(await evaluate("document.querySelector('[data-node-id=source] [data-workflow-node-card]').dataset.detail"), 'overview');
  await clickAt('#detail'); assert.equal(await evaluate("document.querySelector('[data-node-id=source] [data-workflow-node-card]').dataset.detail"), 'full');
  await clickAt('#fit'); await clickAt('[data-node-id=source]'); assert.match(await evaluate("document.querySelector('#status').textContent"), /Selected Orders/);
  await clickAt('#pan');
  assert.equal(await evaluate("document.querySelector('.graphkit-minimap').hidden"), false, 'The minimap must be visible for node interaction.');
  await clickAt('[data-minimap-node=source] path');
  assert.match(await evaluate("document.querySelector('#status').textContent"), /Minimap selected Orders/, 'Minimap node click must survive pointer capture and redraw.');
  await clickAt('#trace'); assert.equal(await evaluate("document.querySelector('[data-workflow-trace]').hidden"), false);
  await clickAt('[data-trace-direction=in]'); assert.equal(await evaluate("document.querySelector('[data-node-id=check]').dataset.traced"), 'false');
  await clickAt('[data-trace-clear]'); assert.equal(await evaluate("document.querySelector('[data-workflow-trace]').hidden"), true);
  console.log('Presentation browser regression passed: rich card, semantic edge, zoom detail and instance event.');

  // Exercise node insertion by dropping onto the actual edge hit target.
  const loadDropExample = async () => {
    await call('Page.navigate', { url: `http://127.0.0.1:${server.port}/editor-actions.html` });
    for (let i = 0; i < 100; i++) { try { if (await evaluate("Boolean(document.querySelector('[data-edge-hit=source-target]'))")) return; } catch { /* Navigating. */ } await new Promise(resolve => setTimeout(resolve, 50)); }
    throw new Error('Node-on-edge demo did not load.');
  };
  const edgeDropPoint = () => evaluate("(() => { const path = document.querySelector('[data-edge-hit=source-target]'); const point = path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM()); return {x:point.x,y:point.y}; })()");
  await loadDropExample();
  let ontoEdge = await edgeDropPoint();
  const nodeDropData = { items: [{ mimeType: 'application/x-graphkit-node+json', data: JSON.stringify({ version: 1, type: 'step', data: { origin: 'edge-drop' } }) }], dragOperationsMask: 1 };
  await call('Input.dispatchDragEvent', {type:'dragEnter', ...ontoEdge, data:nodeDropData});
  await call('Input.dispatchDragEvent', {type:'dragOver', ...ontoEdge, data:nodeDropData});
  await call('Input.dispatchDragEvent', {type:'drop', ...ontoEdge, data:nodeDropData});
  for (let i=0;i<100 && !await evaluate("document.querySelector('#status').textContent.includes('inserted')");i++) await new Promise(resolve=>setTimeout(resolve,50));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /inserted/i, 'External node drop must split the edge.');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-node-id^=external-]'))"), true);
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id]').length"), 2, 'External drop must produce two edges.');
  await loadDropExample(); await clickAt('#add-step');
  const movableNode = await point('[data-node-id^=external-]'); ontoEdge = await edgeDropPoint();
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...movableNode});
  await call('Input.dispatchMouseEvent', {type:'mousePressed', ...movableNode, button:'left', clickCount:1});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...ontoEdge, button:'left', buttons:1});
  await call('Input.dispatchMouseEvent', {type:'mouseReleased', ...ontoEdge, button:'left', clickCount:1});
  for (let i=0;i<100 && !await evaluate("document.querySelector('#status').textContent.includes('inserted')");i++) await new Promise(resolve=>setTimeout(resolve,50));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /inserted/i, 'Existing node drop must split the edge.');
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 1, 'Existing node identity must be retained.');
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id]').length"), 2, 'Existing node drop must produce two edges.');
  await loadDropExample();
  await evaluate("document.querySelector('#reject-connections').checked = true");
  ontoEdge = await edgeDropPoint();
  await call('Input.dispatchDragEvent', {type:'dragEnter', ...ontoEdge, data:nodeDropData});
  await call('Input.dispatchDragEvent', {type:'dragOver', ...ontoEdge, data:nodeDropData});
  await call('Input.dispatchDragEvent', {type:'drop', ...ontoEdge, data:nodeDropData});
  for (let i=0;i<100 && !await evaluate("document.querySelector('#status').textContent.includes('validation')");i++) await new Promise(resolve=>setTimeout(resolve,50));
  assert.match(await evaluate("document.querySelector('#status').textContent"), /validation rejected/i);
  assert.equal(await evaluate("document.querySelectorAll('[data-node-id^=external-]').length"), 0, 'Rejected external insertion must not add a node.');
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id]').length"), 1, 'Rejected external insertion must preserve the edge.');
  await loadDropExample(); await clickAt('#add-step');
  const beforeRejectedMove = await evaluate("(() => { const style = document.querySelector('[data-node-id^=external-]').style; return { left: style.left, top: style.top }; })()");
  await evaluate("document.querySelector('#reject-connections').checked = true");
  const rejectedNode = await point('[data-node-id^=external-]'); ontoEdge = await edgeDropPoint();
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...rejectedNode});
  await call('Input.dispatchMouseEvent', {type:'mousePressed', ...rejectedNode, button:'left', clickCount:1});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...ontoEdge, button:'left', buttons:1});
  await call('Input.dispatchMouseEvent', {type:'mouseReleased', ...ontoEdge, button:'left', clickCount:1});
  assert.match(await evaluate("document.querySelector('#status').textContent"), /validation rejected/i);
  assert.deepEqual(await evaluate("(() => { const style = document.querySelector('[data-node-id^=external-]').style; return { left: style.left, top: style.top }; })()"), beforeRejectedMove, 'Rejected insertion must restore the node position.');
  assert.equal(await evaluate("document.querySelectorAll('[data-edge-id]').length"), 1, 'Rejected existing insertion must preserve the edge.');
  console.log('Node-on-edge browser regression passed: external and existing node drops.');

  // The image server has a distinct origin and intentionally sends no CORS header.
  imageServer = createServer((_request, response) => { response.writeHead(200, { 'content-type': 'image/png' }); response.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')); });
  await new Promise((resolve, reject) => { imageServer.once('error', reject); imageServer.listen(0, '127.0.0.1', resolve); });
  const imagePort = imageServer.address().port;
  await evaluate("(async () => { const module = await import('/dist/bitmap-fixture.js'); window.__bitmapFixture = module.mountBitmapFixture(); })()");
  const pixelCount = await evaluate('window.__bitmapFixture.countMagentaPixels()');
  assert.ok(pixelCount > 50, `Exported PNG lost the custom canvas bitmap (${pixelCount} pixels).`);
  const tainted = await evaluate(`window.__bitmapFixture.taintedError('http://127.0.0.1:${imagePort}/image.png')`);
  assert.match(tainted, /Cannot capture canvas pixels/i, 'A tainted canvas must fail explicitly.');
  await evaluate('window.__bitmapFixture.destroy()');
  console.log('Custom bitmap export browser regression passed: pixel content and explicit taint failure.');
  const edges = await evaluate("(async () => (await import('/dist/bitmap-fixture.js')).countExportedEdgePixels())()");
  assert.equal(edges.jumpHidden, true, 'The jump edge must be hidden in the live canvas before export.');
  assert.equal(edges.jumpStillHidden, true, 'Export must not reveal the jump edge in the live canvas.');
  assert.ok(edges.ordinaryPixels > 10, `Exported PNG is missing ordinary edge pixels (${edges.ordinaryPixels}).`);
  assert.ok(edges.jumpPixels > 10, `Exported PNG is missing hidden jump edge pixels (${edges.jumpPixels}).`);
  console.log(`Exported edge pixels verified: ordinary ${edges.ordinaryPixels}, hidden jump ${edges.jumpPixels}.`);

  // The graph and export run in Node without a DOM. The host rasterizer sends
  // the generated SVG to a real Chromium canvas over the DevTools connection.
  assert.equal(typeof globalThis.document, 'undefined');
  assert.equal(typeof globalThis.window, 'undefined');
  const nodeBundle = await esbuildBuild({ entryPoints: [join(root, '../../packages/graphkit/src/index.ts')], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
  const nodeApi = await import(`data:text/javascript;base64,${Buffer.from(nodeBundle.outputFiles[0].contents).toString('base64')}`);
  const serverState = nodeApi.createGraphState({ nodes: [{ id: 'a', label: 'Before', position: { x: 20, y: 30 }, data: { value: 7 } }, { id: 'b', label: 'End', position: { x: 220, y: 30 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] });
  serverState.updateNode('a', { label: 'Hydrated' });
  const snapshot = serverState.getSnapshot();
  const serverGraph = { nodes: snapshot.nodes.map(node => ({ ...node.position, id: node.id, label: node.label, width: 100, height: 50 })), edges: [{ id: 'ab', path: 'M120 55 L220 55', bounds: { x: 120, y: 55, width: 100, height: 0 } }], theme: { background: '#ffffff', nodeFill: '#ff00ff', nodeBorder: '#000000', nodeText: '#000000', edge: '#000000', font: '12px sans-serif' } };
  let rasterSize;
  const png = await nodeApi.exportWorkflowPng(serverGraph, { scale: 1, rasterize: async (svg, width, height) => {
    rasterSize = { width, height };
    const dataUrl = await evaluate(`(async () => {
      const image = new Image();
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(svg)});
      await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = ${width}; canvas.height = ${height};
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    })()`);
    return new Blob([Buffer.from(dataUrl.split(',')[1], 'base64')], { type: 'image/png' });
  } });
  const bytes = Buffer.from(await png.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'Server export must return a real PNG signature.');
  assert.equal(bytes.readUInt32BE(16), rasterSize.width);
  assert.equal(bytes.readUInt32BE(20), rasterSize.height);
  const pngData = bytes.toString('base64');
  const magentaPixels = await evaluate(`(async () => {
    const image = new Image(); image.src = 'data:image/png;base64,${pngData}'; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data; let count = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 240 && pixels[i + 1] < 15 && pixels[i + 2] > 240 && pixels[i + 3] === 255) count++;
    return count;
  })()`);
  assert.ok(magentaPixels > 100, `Server PNG is missing the rendered node fill (${magentaPixels} pixels).`);
  const hydration = await evaluate(`(async () => {
    const api = await import('/dist/workflow-api.js'); const snapshot = ${JSON.stringify(snapshot)};
    const host = document.createElement('div'); host.style.cssText = 'width:800px;height:400px'; document.body.append(host);
    const canvas = api.createWorkflowCanvas(host, snapshot);
    try { return { snapshot: canvas.getSnapshot(), text: host.querySelector('[data-node-id="a"]')?.textContent, edge: !!host.querySelector('[data-edge-id="ab"]') }; }
    finally { canvas.destroy(); host.remove(); }
  })()`);
  assert.deepEqual(hydration.snapshot, snapshot);
  assert.match(hydration.text, /Hydrated/);
  assert.equal(hydration.edge, true);
  serverState.destroy();
  console.log(`Server PNG and browser hydration passed: ${rasterSize.width}×${rasterSize.height}, ${magentaPixels} node-fill pixels.`);




} finally {
  if (imageServer) await new Promise((resolve) => imageServer.close(resolve));
  socket?.close();
  if (chrome) {
    chrome.kill('SIGTERM');
    await new Promise((resolve) => {
      if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; }
      const timer = setTimeout(resolve, 10000);
      chrome.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
  await build?.dispose();
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
