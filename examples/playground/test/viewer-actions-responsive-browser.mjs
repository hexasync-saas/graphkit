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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-viewer-actions-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/viewer-actions-browser-fixture.ts')], outfile: join(root, 'test/viewer-actions-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/viewer-actions-browser-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/viewer-actions-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/viewer-actions.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Viewer actions demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Viewer actions fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  await call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.viewerActionsFixture && document.querySelector('[data-node-id=a]'))"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Viewer actions fixture did not finish loading.');
  for (const width of [320, 480]) {
    await call('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
    await evaluate(`document.querySelector('#canvas').style.width='${width}px';document.body.style.margin='0'`);
    const result=await evaluate(`(() => {const root=document.querySelector('.graphkit-canvas'); const rr=root.getBoundingClientRect(); const buttons=[...document.querySelector('[data-workflow-viewer-action]').parentElement.querySelectorAll('button')].filter(e=>e.checkVisibility({visibilityProperty:true})); return buttons.map(e=>{const r=e.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {action:e.dataset.workflowViewerAction ?? e.getAttribute('aria-label'),left:r.left,right:r.right,top:r.top,bottom:r.bottom,visible:r.left>=rr.left && r.right<=rr.right && r.top>=rr.top && r.bottom<=rr.bottom,hit:hit===e||e.contains(hit)};});})()`);
    for(const action of ['Keyboard shortcuts','Find a node','Zoom out','Zoom level 100 %','Zoom in','Fit view','resetView','relayout','fullscreen','exportPng']) assert.ok(result.some(item=>item.action===action),`${width}px toolbar must show ${action}: ${JSON.stringify(result.map(item=>item.action))}`);
    assert.ok(result.length>=8,`Expected four viewer actions: ${JSON.stringify(result)}`);
    assert.ok(result.every(item=>item.visible && item.hit),`${width}px viewer actions not reachable: ${JSON.stringify(result)}`);
    await evaluate("document.querySelector('.graphkit-canvas').focus()");
    const focused=[];
    for(let i=0;i<20;i++){await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9}); focused.push(await evaluate("document.activeElement?.dataset?.workflowViewerAction ?? document.activeElement?.getAttribute('aria-label') ?? ''"));}
    for(const item of result) assert.ok(focused.includes(item.action),`${width}px ${item.action} unreachable by Tab`);
  }
  await call('Emulation.setDeviceMetricsOverride',{width:640,height:900,deviceScaleFactor:1,mobile:false});
  await evaluate(`document.body.style.zoom='2';document.querySelector('#canvas').style.width='320px';document.querySelector('#canvas').style.height='180px';window.viewerActionsFixture.canvas.setTexts({viewerActions:{resetView:'Khôi phục góc nhìn ban đầu của sơ đồ',relayout:'Sắp xếp lại toàn bộ sơ đồ quy trình',fullscreen:'Mở chế độ toàn màn hình',exitFullscreen:'Thoát chế độ toàn màn hình',exportPng:'Xuất hình ảnh PNG của sơ đồ'}});window.viewerActionsFixture.canvas.setComposition({labels:{legend:'Chú giải các loại bước và đường nối',back:'Quay lại vị trí trước đó',fitView:'Hiển thị toàn bộ sơ đồ'}})`);
  const labels=await evaluate(`Array.from([...document.querySelector('[data-workflow-viewer-action]').parentElement.querySelectorAll('button')].filter(e=>e.checkVisibility({visibilityProperty:true})),e=>e.dataset.workflowViewerAction ?? e.getAttribute('aria-label'))`);
  assert.ok(labels.length>=8); await evaluate("document.querySelector('.graphkit-canvas').focus()");
  const metrics=await evaluate(`(() => {const p=document.querySelector('[data-workflow-viewer-action]').parentElement;return {height:p.clientHeight,scrollHeight:p.scrollHeight,width:p.clientWidth,scrollWidth:p.scrollWidth};})()`);
  assert.ok(metrics.scrollHeight>metrics.height || metrics.scrollWidth>metrics.width,`200% layout must expose scrollable overflow: ${JSON.stringify(metrics)}`);
  const visited=[]; const issues=[]; const positions=[];
  for(let i=0;i<30;i++){
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    const state=await evaluate(`(() => {const e=document.activeElement;if(!e || !e.closest('[data-workflow-viewer-action]') && !document.querySelector('[data-workflow-viewer-action]').parentElement.contains(e))return null; const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return {action:e.dataset.workflowViewerAction??e.getAttribute('aria-label'),visible:r.left>=p.left-1&&r.right<=p.right+1&&r.top>=p.top-1&&r.bottom<=p.bottom+1,hit:hit===e||e.contains(hit),scrollWidth:e.scrollWidth,clientWidth:e.clientWidth,scrollTop:e.parentElement.scrollTop,scrollLeft:e.parentElement.scrollLeft};})()`);
    if(state && labels.includes(state.action)){visited.push(state.action); positions.push(`${state.scrollLeft}:${state.scrollTop}`); if(!state.visible||!state.hit||state.scrollWidth>state.clientWidth+1) issues.push(state);}
  }
  assert.deepEqual(labels.filter(label=>!visited.includes(label)),[],`200% Vietnamese buttons missing Tab focus: ${JSON.stringify({labels,visited})}`);
  assert.ok(new Set(positions).size>1,`Tab must scroll controls to reveal focused actions: ${JSON.stringify(positions)}`);
  assert.deepEqual(issues,[],`200% Vietnamese buttons obscured or clipped on focus: ${JSON.stringify(issues)}`);
  console.log('Chromium viewer actions responsive regression passed: 320/480px, 200% CSS zoom and long Vietnamese labels, hit testing and Tab reachability.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
