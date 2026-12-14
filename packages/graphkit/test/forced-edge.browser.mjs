import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/forced-edge.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("document.querySelector('#result')?.textContent === 'ready'");
  const read=()=>evaluate(`(()=>{const f=id=>{let e=document.querySelector('[data-edge-id='+id+']'),s=getComputedStyle(e),hit=document.querySelector('[data-edge-hit='+id+']');const marker=e.getAttribute('marker-end')?.match(/#([^\"\)]+)/);let m=marker&&document.getElementById(marker[1])?.querySelector('path');return{stroke:s.stroke,width:s.strokeWidth,dash:s.strokeDasharray,pressed:hit?.getAttribute('aria-pressed'),marker:m&&{stroke:getComputedStyle(m).stroke,fill:getComputedStyle(m).fill}}};let p=document.createElement('span');document.body.append(p);p.style.color='Highlight';const highlight=getComputedStyle(p).color;p.style.color='CanvasText';const text=getComputedStyle(p).color;p.remove();return{e1:f('e1'),e2:f('e2'),highlight,text}})()`);
  for (const theme of ['light','dark']) {
    await evaluate(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);const normal=await read();
    await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});const forced=await read();
    assert.equal(forced.e1.stroke,forced.highlight);assert.equal(forced.e2.stroke,forced.text);assert.equal(forced.e1.pressed,'true');assert.equal(forced.e2.pressed,'false');assert.equal(forced.e1.marker.stroke,forced.e1.stroke);assert.equal(forced.e1.marker.fill,forced.e1.stroke);assert.equal(forced.e2.dash,normal.e2.dash);assert.equal(forced.e2.marker.stroke,normal.e2.marker.stroke);assert.equal(forced.e2.marker.fill,normal.e2.marker.fill);
    await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'none'}]});assert.deepEqual(await read(),normal);
  }
  await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
  await evaluate(`document.querySelector('[data-edge-hit=e1]').focus()`);assert.equal(await evaluate(`getComputedStyle(document.querySelector('[data-edge-focus=e1]')).stroke`),(await read()).highlight);
  const p=await evaluate(`(()=>{const e=document.querySelector('[data-edge-hit=e2]'),v=e.getPointAtLength(e.getTotalLength()/2).matrixTransform(e.getScreenCTM());return{x:v.x,y:v.y}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1});
  assert.equal((await read()).e2.pressed,'true');assert.equal((await read()).e2.stroke,(await read()).highlight);
  const svg=await evaluate('window.fixture.capture()');assert.ok(svg.includes('data-edge-id="e1"'));assert.ok(svg.includes('data-edge-id="e2"'));console.log('Forced colors preserve edge selection, focus, semantic dash and PNG capture.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
