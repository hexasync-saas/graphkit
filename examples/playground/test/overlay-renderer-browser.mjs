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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-overlay-browser-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ stdin: { contents: `
    import '@beehexa/design-tokens/css';
    import { createWorkflowCanvas } from '../../packages/graphkit/src/index.ts';
    import { createApp, defineComponent, h, onUnmounted, ref } from 'vue';
    import React, { useEffect } from 'react';
    import { createRoot } from 'react-dom/client';
    import { flushSync } from 'react-dom';
    const graph={nodes:[{id:'a',label:'Step',position:{x:30,y:30}}],edges:[]};
    window.events={clicks:[], disposed:[]};
    function mountCanvas(id) { const host=document.querySelector('#'+id); const canvas=createWorkflowCanvas(host,graph); canvas.setViewport({x:0,y:0,zoom:1}); const root=host.querySelector('.graphkit-canvas'); return {canvas, root, overlays:canvas.createOverlayRenderer()}; }
    const first=mountCanvas('first'), second=mountCanvas('second'); window.overlayFixture={first,second};
    const placement=(x,y)=>({bounds:{x,y,width:130,height:40},zIndex:5});
    const clicked=name=>window.events.clicks.push(name);
    const vanilla=(container,context)=>{const button=document.createElement('button');button.dataset.fixture=context.key;button.textContent=context.label;button.onclick=()=>clicked(context.key);container.append(button);return {update(next){context=next;button.textContent=next.label;},dispose(){window.events.disposed.push(context.key);button.remove();}}};
    const vue=(container,context)=>{const value=ref(context);const app=createApp(defineComponent({setup(){onUnmounted(()=>window.events.disposed.push('vue'));return()=>h('button',{'data-fixture':'vue',onClick:()=>clicked('vue')},value.value.label)}}));app.mount(container);return {update(next){value.value=next},dispose(){app.unmount()}}};
    const react=(container,context)=>{const root=createRoot(container);const Button=({label})=>{useEffect(()=>()=>window.events.disposed.push('react'),[]);return React.createElement('button',{'data-fixture':'react',onClick:()=>clicked('react')},label)};const draw=value=>flushSync(()=>root.render(React.createElement(Button,{label:value.label})));draw(context);return {update:draw,dispose(){flushSync(()=>root.unmount())}}};
    first.overlays.mount('a','vanilla',vanilla,{key:'vanilla',label:'Vanilla'},placement(100,40));
    first.overlays.mount('a','vue',vue,{label:'Vue'},placement(260,100));
    first.overlays.mount('a','react',react,{label:'React'},placement(420,100));
    second.overlays.mount('a','vanilla',vanilla,{key:'second',label:'Second'},placement(100,40));
    window.placement=placement;
  `, resolveDir: root, sourcefile: 'overlay-fixture.ts', loader: 'ts' }, outfile: join(root, 'test/overlay-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', define: { __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' } });
  const files = new Map(bundle.outputFiles.map(file => [`/${basename(file.path)}`, file.contents]));
  files.set('/', Buffer.from('<!doctype html><html><head><link rel="stylesheet" href="/overlay-fixture.css"><style>#first,#second{width:850px;height:260px}</style></head><body><div id="first"></div><div id="second"></div><script type="module" src="/overlay-fixture.js"></script></body></html>'));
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
  if (!target) throw new Error('Overlay fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.overlayFixture && document.querySelectorAll('[data-fixture]').length === 4)"); } catch { /* Loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Overlay fixture did not finish loading.');
  const click = async selector => {
    const point = await evaluate(`(() => { const b=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}; })()`);
    await call('Input.dispatchMouseEvent', {type:'mouseMoved', ...point}); await call('Input.dispatchMouseEvent', {type:'mousePressed', ...point, button:'left', clickCount:1}); await call('Input.dispatchMouseEvent', {type:'mouseReleased', ...point, button:'left', clickCount:1});
  };
  for (const name of ['vanilla','vue','react']) await click(`#first [data-fixture=${name}]`);
  await click('#second [data-fixture=second]');
  assert.deepEqual(await evaluate('window.events.clicks'), ['vanilla','vue','react','second']);
  await evaluate("window.overlayFixture.first.overlays.update('a','vanilla',{key:'vanilla',label:'Vanilla updated'},window.placement(120,140)); window.overlayFixture.first.overlays.update('a','vue',{label:'Vue updated'},window.placement(280,140)); window.overlayFixture.first.overlays.update('a','react',{label:'React updated'},window.placement(440,140))");
  await evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
  assert.deepEqual(await evaluate("['vanilla','vue','react'].map(key=>document.querySelector('#first [data-fixture='+key+']').textContent)"), ['Vanilla updated','Vue updated','React updated']);
  const originalBounds = await evaluate("(() => { const r=document.querySelector('#first [data-fixture=vue]').getBoundingClientRect();return {x:r.left,y:r.top}; })()");
  await evaluate('window.overlayFixture.first.canvas.setViewport({x:20,y:10,zoom:1.2})');
  const transformedBounds = await evaluate("(() => { const r=document.querySelector('#first [data-fixture=vue]').getBoundingClientRect();return {x:r.left,y:r.top}; })()");
  assert.notDeepEqual(transformedBounds, originalBounds, 'Overlay must follow the canvas viewport.');
  await click('#first [data-fixture=vue]');
  assert.equal(await evaluate('window.events.clicks.at(-1)'), 'vue', 'The transformed overlay must remain hit-testable.');
  await evaluate("document.querySelector('#first [data-fixture=vue]').focus(); window.overlayFixture.first.overlays.update('a','vue',{label:'Vue updated'},window.placement(300,160))");
  assert.equal(await evaluate("document.activeElement?.dataset.fixture"), 'vue', 'Reposition must preserve focus.');
  await evaluate("window.overlayFixture.first.overlays.update('a','vue',{label:'Vue updated'},{...window.placement(300,160),visible:false})");
  assert.equal(await evaluate("document.activeElement?.dataset.nodeId"), 'a', 'Hiding a focused overlay must focus its owning node.');
  await evaluate("window.overlayFixture.first.overlays.remove('a','vanilla'); window.overlayFixture.first.overlays.remove('a','vue')");
  assert.deepEqual((await evaluate('window.events.disposed')).sort(), ['vanilla','vue']);
  assert.equal(await evaluate("Boolean(document.querySelector('#second [data-fixture=second]'))"), true, 'First canvas cleanup must not affect the second instance.');
  await evaluate('window.overlayFixture.first.canvas.destroy()');
  assert.deepEqual((await evaluate('window.events.disposed')).sort(), ['react','vanilla','vue'], 'Canvas destruction must dispose remaining host renderers.');
  assert.equal(await evaluate("Boolean(document.querySelector('#second [data-fixture=second]'))"), true, 'Destroying the first canvas must not affect the second.');
  await click('#second [data-fixture=second]');
  await evaluate('window.overlayFixture.second.canvas.destroy()');
  assert.deepEqual((await evaluate('window.events.disposed')).sort(), ['react','second','vanilla','vue']);
  assert.equal(await evaluate("document.querySelectorAll('[data-workflow-controls-overlay]').length"), 0);
  console.log('Chromium canvas overlay API regression passed: vanilla/Vue/React interaction, update, focus, cleanup and canvas isolation.');
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
