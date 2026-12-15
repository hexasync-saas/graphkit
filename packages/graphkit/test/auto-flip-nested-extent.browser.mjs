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
  const bundle = await build({ entryPoints: ['packages/graphkit/test/auto-flip-nested-extent.browser.fixture.ts'], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${process.env.CONTROLLED ? 'controlled&' : ''}${process.env.DISABLED ? 'disabled&' : ''}${process.env.DEFAULT ? 'default&' : ''}${process.env.BIG ? 'big&' : ''}${process.env.DEFER ? 'defer' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const readyDeadline=Date.now()+10000; while(!await evaluate("Boolean(window.fixture)")){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}
  const layoutDeadline=Date.now()+10000;while((await evaluate('window.fixture.sample()')).outcomes.length<1){if(Date.now()>layoutDeadline)throw Error('initial layout timeout');await new Promise(r=>setTimeout(r,30));}
  const validChildren = sample => { assert.ok(sample.a && sample.b); assert.ok(sample.a.y>=sample.headerBottom && sample.b.y>=sample.headerBottom); assert.ok(sample.a.bottom<=sample.b.y || sample.b.bottom<=sample.a.y || sample.a.right<=sample.b.x || sample.b.right<=sample.a.x); for (const child of [sample.a,sample.b]) { assert.ok(child.x>=sample.frame.x-0.02 && child.right<=sample.frame.x+150*sample.viewport.zoom+0.02); assert.ok(child.y>=sample.frame.y-0.02 && child.bottom<=sample.frame.y+200*sample.viewport.zoom+0.02); } };
  const before=await evaluate('window.fixture.sample()');validChildren(before);assert.equal(await evaluate('window.fixture.flip()'),true);await evaluate('new Promise(r=>setTimeout(r,300))');const after=await evaluate('window.fixture.sample()');assert.ok(Math.abs(before.header.x-after.header.x)<1);assert.ok(Math.abs(before.header.y-after.header.y)<1);console.log('BEFORE',JSON.stringify(before));console.log('GROUP',JSON.stringify(after));assert.deepEqual(after.viewport,before.viewport);assert.deepEqual(after.outside,before.outside);assert.deepEqual(after.sibling,before.sibling);assert.equal(await evaluate('window.fixture.flip()'),true);await evaluate('new Promise(r=>setTimeout(r,300))');const expanded=await evaluate('window.fixture.sample()');console.log('EXPANDED', JSON.stringify(expanded));assert.equal(expanded.outcomes.length,3);assert.deepEqual(expanded.header,before.header);assert.deepEqual(expanded.outside,before.outside);assert.deepEqual(expanded.sibling,before.sibling);assert.deepEqual(expanded.viewport,before.viewport);validChildren(expanded);await evaluate('window.fixture.destroy()');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
