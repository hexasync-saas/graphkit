import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-zoom-tab-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/layout-nested-fraction-solved.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${process.env.MODE ?? "managed"}${process.env.TIGHT ? "&tight=1" : ""}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const mode = process.env.MODE ?? 'managed';
  const wait = async (condition) => { const end=Date.now()+10000; while(Date.now()<end){const value=await evaluate('window.fixture.sample()');if(condition(value))return value;await new Promise(r=>setTimeout(r,30));}throw Error('Layout did not finish'); };
  const readyDeadline=Date.now()+10000;while(!await evaluate('Boolean(window.fixture)')){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}
  const click = async () => { const p=await evaluate('window.fixture.point()'); await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1}); };
  await evaluate('window.fixture.zoom(.7)'); await click(); const first = await wait(value=>value.outcomes.length || value.errors.length); console.log('OBSERVED', JSON.stringify(first));
  if (mode === 'defer') { assert.deepEqual(first.outcomes,['proposed']);assert.deepEqual(first.a,{x:260,y:120});assert.deepEqual(first.b,{x:400,y:120}); }
  else if (mode === 'margin') { assert.deepEqual(first.outcomes, ['committed']); assert.equal(first.errors.length, 0); assert.notEqual(first.a.x, 250); }
  else if (mode === 'important') { assert.equal(first.outcomes.length, 0); assert.match(first.errors[0], /geometry changed after commit/i); assert.equal(first.a.x, 250); assert.ok(first.ar > first.bl); }
  else if (mode === 'css' || mode === 'stale' || mode === 'reentry') { assert.equal(first.outcomes.length,0);assert.match(first.errors[0],/geometry changed/i);if(mode==='reentry'){assert.equal(first.hostLabel,'host change');assert.equal(first.following,0);}else assert.deepEqual(first.a,{x:250,y:58}); }
  else {
    const valid = value => { assert.equal(value.outcomes.at(-1),'committed');assert.ok(value.ar<=value.bl);assert.ok(value.at>=value.headerBottom);assert.deepEqual(value.a,{x:250,y:58});assert.deepEqual(value.b,{x:290.390625,y:58}); };
    valid(first);assert.equal(first.proposalZoom,.7);
    if (mode === 'repeat' || mode === 'controlled-repeat') { await evaluate('window.fixture.zoom(.5)');assert.equal((await evaluate('window.fixture.sample()')).zoom,.5);await click();const second=await wait(value=>value.outcomes.length>=2||value.errors.length);assert.equal(second.errors.length,0);valid(second); }
  }
  await evaluate('window.fixture.destroy()');console.log(`Fractional nested layout ${mode} passed.`);

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
