import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-middle-pan-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/middle-pan.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent"); if (output !== 'ready') throw Error(output);
  const drag = async (x, y, dx, dy) => {
    await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y });
    await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'middle', buttons:4, clickCount:1 });
    await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:x+dx, y:y+dy, button:'middle', buttons:4 });
    await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:x+dx, y:y+dy, button:'middle', buttons:0, clickCount:1 });
  };
  const node = await evaluate("(() => { const r=window.middlePan.node().getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()");
  await drag(node.x,node.y,30,15); const afterNode=await evaluate('window.middlePan.canvas.getViewport()'); assert.equal(afterNode.x,30);assert.equal(afterNode.y,15);
  const edge = await evaluate("(() => { const p=window.middlePan.edge(); const q=p.getPointAtLength(p.getTotalLength()/2).matrixTransform(p.getScreenCTM()); return {x:q.x,y:q.y}; })()");
  await drag(edge.x,edge.y,20,10); const afterEdge=await evaluate('window.middlePan.canvas.getViewport()'); assert.equal(afterEdge.x,50);assert.equal(afterEdge.y,25);
  const selected=await evaluate('window.middlePan.canvas.getSelectedNodes().length + window.middlePan.canvas.getSelectedEdges().length');assert.equal(selected,0);
  await evaluate('window.middlePan.cleanup()'); console.log('Chromium middle-button pan works on nodes and edges.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
