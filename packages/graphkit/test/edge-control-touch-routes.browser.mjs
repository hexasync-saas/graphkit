// F34 (story 6-3): runs the 19 modes of edge-control-touch.browser.mjs on other route types.
// Without MODE/ROUTE it spawns itself for every MODE x ROUTE and reports a matrix; exit code 1 when any case fails.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const MODES = ['44','single','single-controlled','tap','before-move','host-resume','host-capture','stop','outside','shadow','closed','reentry','throw','replace-throw','destroy-capture','missing-id','orphan','replace-pan','replace-same-id'];
const ROUTES = (process.env.ROUTES ?? 'orthogonal,bezier,self').split(',');
if (!process.env.MODE) {
  const failures = [];
  for (const route of ROUTES) for (const mode of MODES) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, MODE: mode, ROUTE: route }, encoding: 'utf8' });
    const ok = run.status === 0; if (!ok) failures.push({ route, mode, error: (run.stderr.match(/(AssertionError[^\n]*|Error[^\n]*)/) ?? [run.stderr.slice(0, 300)])[0] });
    console.log(`${ok ? 'PASS' : 'FAIL'} route=${route} mode=${mode}`);
  }
  console.log(`${ROUTES.length * MODES.length - failures.length}/${ROUTES.length * MODES.length} passed`); for (const failure of failures) console.log('FAIL', JSON.stringify(failure));
  process.exit(failures.length ? 1 : 0);
}
if (!process.env.ROUTE) process.env.ROUTE = 'orthogonal';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'edge-touch-routes-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/edge-control-touch-routes.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${process.env.MODE}&route=${process.env.ROUTE}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  const routeInfo = await evaluate('window.fixture.route()'); console.log('route', routeInfo.route, routeInfo.d); assert.ok(routeInfo.d, 'edge path must render for the route');
  switch (process.env.MODE) {
    case '44': {
  const p=await evaluate('window.fixture.point()');p.x+=20;p.y+=20;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'single': {
  const p=await evaluate('window.fixture.point()');p.x+=20;p.y+=20;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await new Promise(r=>setTimeout(r,30));const result=await evaluate('window.fixture.read()');console.log('single drag',result);assert.deepEqual(result.starts,['ab']);assert.deepEqual(result.outcomes,['committed']);assert.equal(result.points[0].x,146);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'single-controlled': {
  const p=await evaluate('window.fixture.point()');p.x+=20;p.y+=20;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await new Promise(r=>setTimeout(r,30));const result=await evaluate('window.fixture.read()');console.log('single drag',result);assert.deepEqual(result.starts,['ab']);assert.deepEqual(result.outcomes,['proposed']);assert.equal(result.points[0].x,140);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'tap': {
  const p=await evaluate('window.fixture.point()');p.x+=20;p.y+=20;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await new Promise(r=>setTimeout(r,30));const result=await evaluate('window.fixture.read()');console.log('stationary tap',result);assert.deepEqual(result.starts,[]);assert.deepEqual(result.points,[{x:140,y:100}]);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'before-move': {
  const p=await evaluate('window.fixture.point()');p.x+=20;p.y+=20;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,[]);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'host-resume': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.block(true)');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});const afterSecond=await evaluate('window.fixture.read()');console.log('host-prevented secondary',afterSecond);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+23,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.equal(result.viewport.zoom,.5);assert.deepEqual(result.outcomes,['committed']);assert.ok(result.points[0].x>140);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'host-capture': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.captureSecondary()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});console.log('host-capture',await evaluate('window.fixture.hasSecondary()'));assert.equal(await evaluate('window.fixture.hasSecondary()'),true);await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'stop': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.captureSecondary()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});console.log('host-capture',await evaluate('window.fixture.hasSecondary()'));assert.equal(await evaluate('window.fixture.hasSecondary()'),true);await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await new Promise(r=>setTimeout(r,20));const ended=await evaluate('window.fixture.read()');console.log('ended',ended.viewportTypes);assert.ok(ended.viewportTypes.includes('end'));await evaluate('window.fixture.destroy()');
      break;
    }
    case 'outside': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:900,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'shadow': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'closed': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.ok(result.viewport.zoom>.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'reentry': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.cancelChangesViewport()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.deepEqual(result.viewport,{x:500,y:30,zoom:1});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await evaluate('window.fixture.destroy()');
      break;
    }
    case 'throw': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.throwStart()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.equal(result.viewport.zoom,.5);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:400,y:300});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:400,y:300,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:430,y:300,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:430,y:300,button:'left',buttons:0,clickCount:1});const after=await evaluate('window.fixture.read()');console.log('after replacement',after);assert.ok(after.viewport.x!==0);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'replace-throw': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.throwStart()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x-20,y:p.y,id:1},{x:p.x+110,y:p.y+30,id:2}]});await new Promise(r=>setTimeout(r,50));const result=await evaluate('window.fixture.read()');console.log('pinch',result);assert.deepEqual(result.starts,['ab']);assert.deepEqual(result.viewport,{x:500,y:30,zoom:1});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:400,y:300});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:400,y:300,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:430,y:300,button:'left',buttons:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:430,y:300,button:'left',buttons:0,clickCount:1});const after=await evaluate('window.fixture.read()');console.log('after replacement',after);assert.ok(after.viewport.x>500);await evaluate('window.fixture.destroy()');
      break;
    }
    case 'destroy-capture': {
  const p=await evaluate('window.fixture.point()');p.y+=8;assert.equal(await evaluate(`window.fixture.isScene(${p.x},${p.y})`),true);await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+3,y:p.y,id:1}]});await evaluate('window.fixture.captureSecondary()');await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{x:p.x+80,y:p.y+30,id:2}]});console.log('host-capture',await evaluate('window.fixture.hasSecondary()'));assert.equal(await evaluate('window.fixture.hasSecondary()'),true);await evaluate('window.fixture.destroy()');assert.equal(await evaluate('window.fixture.hasSecondary()'),true);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      break;
    }
    case 'missing-id':
    case 'orphan':
    case 'replace-pan':
    case 'replace-same-id': {
      const p = await evaluate('window.fixture.point()'); p.y += 8;
      await call('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
      await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
      await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + 3, y: p.y, id: 1 }] });
      await evaluate('window.fixture.armReentrantStart()');
      await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x + 3, y: p.y, id: 1 }, { x: p.x + 80, y: p.y + 30, id: 2 }] });
      const result = await evaluate('window.fixture.probeAfterReentry()');
      if (process.env.MODE === 'missing-id') { assert.deepEqual(result.starts, ['ab', 'ab']); assert.deepEqual(result.after, result.before); }
      else { assert.deepEqual(result.starts, ['ab']); }
      if (process.env.MODE !== 'missing-id') { assert.equal(result.after.zoom, result.before.zoom); assert.equal(result.after.x, result.before.x + 20); }
      await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await evaluate('window.fixture.destroy()');
      break;
    }
    default: throw Error('Set MODE to a supported case.');
  }
  const errors = await evaluate('window.observedErrors');
  if (['throw', 'replace-throw'].includes(process.env.MODE)) { assert.equal(errors.length, 1); assert.match(errors[0], /test begin failure/); }
  else assert.deepEqual(errors, []);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
