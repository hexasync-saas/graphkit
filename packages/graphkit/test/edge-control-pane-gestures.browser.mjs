import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
// Without MODE it spawns itself once per case, one browser at a time; exit code 1 when any case fails.
const MODES = ['controlled', 'clip', 'viewport', 'pinch-moved', 'host', 'click', 'lateclip', 'disabled'];
if (!process.env.MODE) {
  let failed = 0;
  for (const mode of MODES) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, MODE: mode }, encoding: 'utf8' });
    if (run.status !== 0) failed++; console.log(`${run.status === 0 ? 'PASS' : 'FAIL'} mode=${mode}${run.status === 0 ? '' : `\n${run.error ?? run.stderr}`}`);
  }
  console.log(`${MODES.length - failed}/${MODES.length} passed`); process.exit(failed ? 1 : 0);
}
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/edge-control-pane-gestures.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${process.env.MODE ? `?${process.env.MODE}` : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  switch (process.env.MODE) {
    case 'controlled': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+20,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+20,y:p.y,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('host cancelled',result);assert.deepEqual(result.starts,['ab']);assert.deepEqual(result.outcomes,['proposed']);assert.deepEqual(result.points,[{x:140,y:100}]);assert.equal(result.paneDowns,1);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'clip': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);await evaluate('window.fixture.clip()');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+20,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+20,y:p.y,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('clip',result);assert.deepEqual(result.starts,[]);assert.equal(result.paneDowns,1);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'viewport': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);await evaluate('window.fixture.onCancelViewport()');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+20,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+20,y:p.y,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('viewport reentry',result);assert.deepEqual(result.starts,[]);assert.equal(result.paneDowns,1);assert.deepEqual(result.viewport,{x:500,y:30,zoom:1});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'pinch-moved': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.deepEqual(result.cancels,['ab']);assert.deepEqual(result.outcomes,[]);assert.deepEqual(result.points,[{x:140,y:100}]);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'host': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);await evaluate('window.fixture.block(true)');
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+20,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+20,y:p.y,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('host cancelled',result);assert.deepEqual(result.starts,[]);assert.equal(result.paneDowns,1);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'click': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('host cancelled',result);assert.deepEqual(result.starts,[]);assert.equal(result.paneDowns,1);assert.match(result.clickTarget,/graphkit-canvas/);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'lateclip': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await evaluate('window.fixture.clip()');await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+20,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+20,y:p.y,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('host cancelled',result);assert.deepEqual(result.starts,[]);assert.equal(result.paneDowns,1);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'disabled': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y}).hasAttribute('data-workflow-scene')`),true);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await evaluate('window.fixture.disable()');await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+20,y:p.y,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+20,y:p.y,button:'left',buttons:0,clickCount:1});const result=await evaluate('window.fixture.read()');console.log('pointer-events none',result);assert.deepEqual(result.starts,[]);assert.equal(result.paneDowns,1);await evaluate('window.fixture.destroy()');
      break;
    }
    default: throw Error('Set MODE to a supported case.');
  }
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
