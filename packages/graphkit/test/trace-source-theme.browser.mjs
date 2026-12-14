import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-card-anatomy-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/trace-source-theme.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${process.env.MODE ?? "none"}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2 = Date.now()+10000;
  while (!await evaluate('Boolean(window.fixture)')) { if(Date.now()>deadline2) throw Error('not ready'); await new Promise(r=>setTimeout(r,30)); }
  const first=await evaluate('window.fixture.read()');assert.deepEqual(first,{bg:'rgb(10, 20, 30)',fg:'rgb(240, 230, 220)',border:'rgb(55, 66, 77)',button:'rgb(240, 230, 220)',buttonBg:'rgb(10, 20, 30)',input:'rgb(240, 230, 220)',selected:'true'});
  assert.equal(await evaluate("document.querySelector('[data-trace-id]').textContent"),'A'); await evaluate("document.querySelector('#host').style.setProperty('--graphkit-font-mono','monospace')"); assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-trace-id]')).fontFamily"),'monospace');
  await evaluate('window.fixture.localize()'); assert.equal(await evaluate("document.querySelector('[role=status]').textContent"),'Đang theo dõi A · 3/4'); assert.equal(await evaluate("document.querySelector('[data-trace-id]').textContent"),'A');
  await evaluate("document.querySelector('#host').style.cssText += ';--graphkit-trace-bar-padding:3px 7px;--graphkit-trace-bar-radius:14px;--graphkit-trace-bar-track:rgb(1, 2, 3);--graphkit-segment-gap:6px;--graphkit-segment-padding:4px;--graphkit-segment-item-padding:3px 8px;--graphkit-segment-fg:rgb(90, 80, 70);--graphkit-segment-on-shadow:rgb(4, 5, 6) 0px 0px 2px;--graphkit-chrome-font-size:19px;--graphkit-control-font-weight:700;--graphkit-focus-outline:3px solid rgb(9, 8, 7);--graphkit-focus-outline-offset:4px'");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-trace]')).padding"),'3px 7px');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=group]')).backgroundColor"),'rgb(1, 2, 3)');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=group]')).gap"),'6px');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-trace]')).fontSize"),'19px'); assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-trace-direction=out]')).fontWeight"),'700');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-trace-direction=out]')).color"),'rgb(90, 80, 70)');
  assert.match(await evaluate("getComputedStyle(document.querySelector('[data-trace-direction=in]')).boxShadow"),/rgb\(4, 5, 6\)/);
  await evaluate("document.querySelector('#host').style.setProperty('--graphkit-focus-ring','rgb(6, 7, 8) 0px 0px 4px')");
  await evaluate("document.querySelector('[data-trace-direction=in]').focus()"); assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-trace-direction=in]')).outlineWidth"),'3px'); assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-trace-direction=in]')).outlineOffset"),'4px');
  assert.match(await evaluate("getComputedStyle(document.querySelector('[data-trace-direction=in]')).boxShadow"),/rgb\(6, 7, 8\)/);
  await evaluate("document.querySelector('#host').style.setProperty('--graphkit-trace-bar-control-height','8px')"); await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1}); assert.ok(await evaluate("document.querySelector('[data-trace-increase]').getBoundingClientRect().height >= 44")); await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  await evaluate('window.fixture.theme()');const changed=await evaluate('window.fixture.read()');assert.equal(changed.bg,'rgb(20, 30, 40)');assert.equal(changed.fg,'rgb(220, 210, 200)');assert.equal(changed.button,changed.fg);assert.equal(changed.buttonBg,changed.bg);assert.equal(changed.selected,'true');assert.equal(changed.input,changed.fg);
  await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});const forced=await evaluate('window.fixture.read()');assert.notEqual(forced.bg,forced.fg);await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'none'}]});await evaluate('window.fixture.clear()');const fallback=await evaluate('window.fixture.read()');assert.equal(fallback.bg,'rgb(255, 255, 255)');assert.equal(fallback.fg,'rgb(43, 42, 40)');await evaluate('window.fixture.destroy()');console.log('Trace source theme passed.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
