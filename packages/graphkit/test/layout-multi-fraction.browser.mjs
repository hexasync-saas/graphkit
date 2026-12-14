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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/layout-multi-fraction.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${process.env.MODE ?? "managed"}${process.env.TIGHT ? "&tight=1" : ""}${process.env.PARENT ? "&parent=1" : ""}${process.env.MIXED ? "&mixed=1" : ""}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const mode = process.env.MODE ?? 'managed';
  const zoom = Number(process.env.ZOOM ?? (['cancel-measure', 'missing-post-measure', 'tuple-css', 'post-host-mutation', 'post-graph-change', 'cancel-post-input', 'post-host-mutation-controlled', 'cancel-post-input-controlled', 'pre-host-mutation-controlled', 'pre-graph-change-controlled'].includes(mode) ? 0.7 : 0.7));
  assert.ok(Number.isFinite(zoom) && zoom > 0);
  const wait = async (condition) => { const end=Date.now()+10000; while(Date.now()<end){const value=await evaluate('window.fixture.sample()');if(condition(value))return value;await new Promise(r=>setTimeout(r,30));}throw Error('Layout did not finish'); };
  const readyDeadline=Date.now()+10000;while(!await evaluate('Boolean(window.fixture)')){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}
  const click = async () => { const p=await evaluate('window.fixture.point()'); await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1}); };
  if (zoom !== 1) await evaluate(`window.fixture.zoom(${zoom})`);
  await click(); const first = await wait(value=>value.outcomes.length || value.errors.length);
  if (mode === 'defer') { assert.deepEqual(first.outcomes,['proposed']);assert.equal(first.applied,0);assert.deepEqual(first.a,{x:260,y:120});assert.deepEqual(first.b,{x:400,y:120}); }
  else if (mode === 'cancel-measure') {
    assert.deepEqual(first.outcomes, ['cancelled']);
    assert.deepEqual(first.errors, []);
    assert.equal(first.hostLabel, 'host change');
    assert.equal(first.proposals, 0);
    // Both groups (g, g2) start their header measurement before the host change lands.
    assert.equal(first.measurementStarts, 2);
    assert.equal(first.measurementDisconnects, 2);
  }
  else if (mode === 'post-graph-change') {
    assert.deepEqual(first.outcomes, []);
    assert.match(first.errors[0], /geometry changed/i);
    assert.equal(first.applied, 0);
    assert.equal(first.hostLabel, 'host change');
  }
  else if (mode.startsWith('cancel-post-input')) {
    assert.deepEqual(first.outcomes, ['cancelled']);
    assert.deepEqual(first.errors, []);
    assert.equal(first.applied, 0);
  }
  else if (mode === 'pre-graph-change-controlled') {
    assert.deepEqual(first.outcomes, ['cancelled']);
    assert.deepEqual(first.errors, []);
    assert.equal(first.applied, 0);
    assert.equal(first.proposals, 0);
    assert.equal(first.hostLabel, 'host change');
  }
  else if (mode.startsWith('pre-host-mutation')) {
    assert.deepEqual(first.outcomes, []);
    assert.match(first.errors[0], /geometry changed/i);
    assert.equal(first.applied, 0);
    assert.equal(first.layoutProposals, 0);
  }
  else if (mode.startsWith('post-host-mutation')) {
    assert.deepEqual(first.outcomes, []);
    assert.match(first.errors[0], /geometry changed/i);
    assert.equal(first.applied, 0);
    assert.ok(first.dw > 60, 'host CSS width remains applied');
    assert.equal(first.measurementStarts, 4); assert.equal(first.measurementDisconnects, 3);
  }
  else if (mode === 'missing-post-measure') {
    assert.deepEqual(first.outcomes, []);
    assert.match(first.errors[0], /geometry changed after commit/i);
    assert.equal(first.applied, 0);
    assert.equal(first.zoom, zoom);
    // Pre-commit: one observer per group header (g, g2). Post-commit: one
    // observer re-measuring both headers. Each observer is disconnected.
    assert.equal(first.measurementStarts, 4);
    assert.equal(first.measurementDisconnects, 3);
  }
  else if (mode === 'tuple-css') {
    assert.deepEqual(first.outcomes, []);
    assert.match(first.errors[0], /geometry changed after commit/i);
    assert.deepEqual(first.a, { x:250, y:58 });
    assert.equal(first.applied, 0);
    assert.equal(first.zoom, zoom);
    assert.ok(first.ar <= first.bl);
    assert.ok(first.ar > first.frameLeft + 100250 * zoom);
  }
  else if (mode === 'margin') { assert.deepEqual(first.outcomes, ['committed']); assert.equal(first.errors.length, 0); assert.notEqual(first.a.x, 250); }
  else if (mode === 'important') {
    assert.deepEqual(first.outcomes, []);
    assert.match(first.errors[0], /geometry changed after commit/i);
    assert.equal(first.applied, 0);
    assert.equal(first.zoom, zoom);
    if (!process.env.PARENT && !process.env.MIXED) assert.equal(first.a.x, 250);
    assert.ok(first.a.x < first.b.x, 'the graph places A before B');
    assert.ok(first.ar > first.bl, 'the host stylesheet prevents the rendered A from fitting before B');
  }
  else if (mode === 'css' || mode === 'stale' || mode === 'reentry') { assert.equal(first.outcomes.length,0);assert.match(first.errors[0],/geometry changed/i);if(mode==='reentry'){assert.equal(first.hostLabel,'host change');assert.equal(first.following,0);}else assert.deepEqual(first.a,{x:250,y:58}); }
  else {
    const valid = value => { assert.equal(value.outcomes.at(-1),'committed');assert.ok(value.ar<=value.bl);assert.ok(value.at>=value.headerBottom);assert.ok(value.cr<=value.dl);assert.ok(value.ct>=value.h2 && value.dt>=value.h2);assert.deepEqual(value.c,{x:250,y:58});assert.deepEqual(value.d,{x:290.390625,y:58});assert.ok(value.bt>=value.headerBottom);assert.ok(value.al>=value.frameLeft && value.br<=value.frameRight && value.ab<=value.frameBottom && value.bb<=value.frameBottom);if (process.env.MIXED) { assert.ok(value.bl >= value.frameLeft + 270 * value.zoom); assert.ok(value.br <= value.frameLeft + 350 * value.zoom); } if (!process.env.PARENT && !process.env.MIXED) { assert.deepEqual(value.a,{x:250,y:58});assert.deepEqual(value.b,{x:290.390625,y:58}); } };
    valid(first);assert.equal(first.proposalZoom,zoom);
    if (mode === 'repeat' || mode === 'controlled-repeat') { await evaluate('window.fixture.zoom(.5)');assert.equal((await evaluate('window.fixture.sample()')).zoom,.5);await click();const second=await wait(value=>value.outcomes.length>=2||value.errors.length);assert.equal(second.errors.length,0);valid(second); }
  }
  await evaluate('window.fixture.destroy()');console.log(`Fractional nested layout ${mode} passed.`);

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
