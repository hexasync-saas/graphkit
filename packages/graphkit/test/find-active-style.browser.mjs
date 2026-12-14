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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/find-active-style.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2=Date.now()+10000;while(!await evaluate("Boolean(window.fixture)")){if(Date.now()>deadline2)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}const light=await evaluate('window.fixture.read()');assert.equal(light.rows[0].selected,'true');assert.equal(light.rows[0].bg,light.active);assert.ok(light.rows[0].shadow.includes(light.indicator));assert.equal(light.focus,true);assert.equal(light.surface,light.expectedSurface);assert.notEqual(light.shadow,'none');assert.equal(light.border,'0px');assert.equal(light.divider,'1px');assert.equal(light.outline,'solid');assert.notEqual(light.nameFont,light.idFont);assert.equal(light.detailColor,light.muted);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40,nativeVirtualKeyCode:40});const next=await evaluate('window.fixture.read()');assert.equal(next.rows[1].selected,'true');assert.equal(next.rows[1].bg,next.active);assert.equal(next.rows[0].selected,'false');assert.equal(next.focus,true);
  const p=await evaluate('window.fixture.point(1)');await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});const hover=await evaluate('window.fixture.read()');assert.equal(hover.rows[1].bg,hover.hover);
  await evaluate("window.fixture.theme('dark')");const dark=await evaluate('window.fixture.read()');assert.equal(dark.rows[1].bg,dark.hover);assert.notEqual(dark.hover,hover.hover);assert.equal(dark.surface,dark.expectedSurface);assert.notEqual(dark.surface,light.surface);await call('Emulation.setDeviceMetricsOverride',{width:600,height:700,deviceScaleFactor:1,mobile:false});const narrow=await evaluate('window.fixture.read()');assert.ok(narrow.rowHeight>=44);await evaluate('window.fixture.override()');const custom=await evaluate('window.fixture.read()');assert.equal(custom.surface,'rgb(1, 2, 3)');assert.ok(custom.rowHeight>=55);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:799,y:599});await evaluate('window.fixture.rtl()');await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');const rtl=await evaluate('window.fixture.read()');const selectedRtl=rtl.rows.find(row=>row.selected==='true');assert.ok(selectedRtl);assert.match(selectedRtl.shadow, /-2px/);console.log('Find active and hover states follow tokens in light/dark and RTL.');await evaluate('window.fixture.destroy()');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
