import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'whiteboard-label-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/whiteboard-label.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  for (const [kind, expected] of [
    ['wrapped', {checked:true, starts:0, hostEvents:1}],
    ['for', {checked:true, starts:0, hostEvents:2}],
    ['open', {checked:true, starts:0, hostEvents:3}],
    ['closed', {checked:true, starts:0, hostEvents:4}],
    ['plain', {checked:null, starts:1, hostEvents:4}],
  ]) {
    const p = await evaluate(`window.fixture.point(${JSON.stringify(kind)})`);
    await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:p.x,y:p.y});
    await call('Input.dispatchMouseEvent', {type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1});
    assert.deepEqual(await evaluate(`window.fixture.read(${JSON.stringify(kind)})`), expected, kind);
  }
  const plainPoint = await evaluate("window.fixture.point('plain')");
  const clickPlain = async () => { await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:plainPoint.x,y:plainPoint.y}); await call('Input.dispatchMouseEvent', {type:'mousePressed',x:plainPoint.x,y:plainPoint.y,button:'left',buttons:1,clickCount:1}); await call('Input.dispatchMouseEvent', {type:'mouseReleased',x:plainPoint.x,y:plainPoint.y,button:'left',buttons:0,clickCount:1}); };
  await evaluate('window.fixture.setPreventPointerDown(true)'); await clickPlain();
  assert.deepEqual(await evaluate("window.fixture.read('plain')"), {checked:null, starts:1, hostEvents:5});
  await evaluate('window.fixture.setPreventPointerDown(false)'); await clickPlain();
  assert.deepEqual(await evaluate("window.fixture.read('plain')"), {checked:null, starts:2, hostEvents:5});
  await call('Emulation.setDeviceMetricsOverride', {width:1100,height:800,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:2});
  const touchPoint = await evaluate("window.fixture.point('plain')");
  await call('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:950,y:700,id:1}]});
  await call('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:950,y:700,id:1},{x:touchPoint.x,y:touchPoint.y,id:2}]});
  assert.deepEqual(await evaluate("window.fixture.read('plain')"), {checked:null, starts:2, hostEvents:6});
  await call('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await call('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:touchPoint.x,y:touchPoint.y,id:3}]});
  assert.deepEqual(await evaluate("window.fixture.read('plain')"), {checked:null, starts:3, hostEvents:6});
  await call('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:touchPoint.x,y:touchPoint.y,id:3},{x:touchPoint.x+30,y:touchPoint.y,id:4}]});
  assert.deepEqual(await evaluate("window.fixture.read('plain')"), {checked:null, starts:3, hostEvents:6});
  await call('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  await call('Emulation.setTouchEmulationEnabled', {enabled:false});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:plainPoint.x,y:plainPoint.y});
  await call('Input.dispatchMouseEvent', {type:'mousePressed',x:plainPoint.x,y:plainPoint.y,button:'left',buttons:1,clickCount:1});
  const preview=await evaluate('window.fixture.preview()'); assert.equal(preview.dot,true); assert.equal(preview.dotPainted,true); assert.equal(preview.ink,preview.brand); assert.equal(preview.pathInk,preview.brand);
  await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:plainPoint.x,y:plainPoint.y,button:'left',buttons:1});
  assert.equal((await evaluate('window.fixture.preview()')).dot,true);
  await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:plainPoint.x+20,y:plainPoint.y,button:'left',buttons:1});
  assert.equal((await evaluate('window.fixture.preview()')).dot,false);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',x:plainPoint.x+20,y:plainPoint.y,button:'left',buttons:0,clickCount:1});
  await evaluate('window.fixture.rectangleMode()'); await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:plainPoint.x,y:plainPoint.y});
  await call('Input.dispatchMouseEvent', {type:'mousePressed',x:plainPoint.x,y:plainPoint.y,button:'left',buttons:1,clickCount:1});
  assert.deepEqual(await evaluate('window.fixture.rectanglePreview()'), {x:plainPoint.x,y:plainPoint.y,width:1,height:1,painted:true});
  await call('Input.dispatchMouseEvent', {type:'mouseMoved',x:plainPoint.x+40,y:plainPoint.y,button:'left',buttons:1});
  assert.deepEqual(await evaluate('window.fixture.rectanglePreview()'), {x:plainPoint.x,y:plainPoint.y,width:40,height:1,painted:true});
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',x:plainPoint.x+40,y:plainPoint.y,button:'left',buttons:0,clickCount:1});
  await evaluate('window.fixture.destroy()'); console.log('Native labels, cancelled pointerdown and the next whiteboard gesture behave correctly.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
