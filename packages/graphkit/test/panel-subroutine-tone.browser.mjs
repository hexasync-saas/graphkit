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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/panel-subroutine-tone.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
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
  const mode=process.env.MODE??'none',card=['card','both'].includes(mode),panel=['header','both'].includes(mode);const first=await evaluate('window.fixture.read()');assert.equal(first.regular,card?'rgb(10, 20, 30)':'rgb(1, 80, 140)');assert.equal(first.group,first.regular);assert.equal(first.panelBg,panel?'rgb(70, 80, 90)':'rgb(1, 80, 140)');assert.equal(first.panelFg,panel?'rgb(100, 110, 120)':'rgb(255, 255, 255)');
  await evaluate(`window.fixture.theme('rgb(11, 81, 141)','rgb(250, 249, 248)')`);const changed=await evaluate('window.fixture.read()');assert.equal(changed.regular,card?first.regular:'rgb(11, 81, 141)');assert.equal(changed.group,changed.regular);assert.equal(changed.panelBg,panel?first.panelBg:'rgb(11, 81, 141)');assert.equal(changed.panelFg,panel?first.panelFg:'rgb(250, 249, 248)');
  assert.ok(await evaluate('window.fixture.png()')>0);await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});const forced=await evaluate('window.fixture.read()');assert.notEqual(forced.panelBg,forced.panelFg);await call('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'none'}]});await evaluate('window.fixture.clear()');const fallback=await evaluate('window.fixture.read()');assert.equal(fallback.regular,card?first.regular:'rgb(241, 241, 240)');assert.equal(fallback.panelBg,panel?first.panelBg:'rgb(241, 241, 240)');await evaluate('window.fixture.destroy()');console.log(`Panel/subroutine source tones ${mode} passed.`);


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
