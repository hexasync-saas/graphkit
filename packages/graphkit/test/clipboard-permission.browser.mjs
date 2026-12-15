import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-clipboard-permission-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/clipboard-permission.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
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
  const origin = `http://127.0.0.1:${port}`;
  const browserWs = JSON.parse(await (await fetch(`http://127.0.0.1:${debug}/json/version`)).text()).webSocketDebuggerUrl;
  const bsock = new WebSocket(browserWs); await new Promise((ok, fail) => { bsock.addEventListener('open', ok, { once: true }); bsock.addEventListener('error', fail, { once: true }); });
  let bseq = 0; const bcall = (method, params = {}) => new Promise((ok, fail) => { const id = ++bseq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; bsock.removeEventListener('message', l); v.error ? fail(Error(JSON.stringify(v.error))) : ok(v.result); }; bsock.addEventListener('message', l); bsock.send(JSON.stringify({ id, method, params })); });
  await call('Page.enable'); await call('Page.bringToFront'); await call('Emulation.setFocusEmulationEnabled', { enabled: true });
  let failures = 0;
  for (const setting of ['granted', 'denied']) for (const controlled of [false, true]) {
    for (const name of ['clipboard-read', 'clipboard-write']) await bcall('Browser.setPermission', { permission: { name }, setting, origin });
    const r = (await call('Runtime.evaluate', { expression: `window.fixture.run(${controlled})`, awaitPromise: true, returnByValue: true, userGesture: true })).result.value;
    const label = `${setting} ${controlled ? 'controlled' : 'managed'}`;
    try {
      if (setting === 'granted') {
        assert.equal(r.copy, 'ok'); // pasteWorkflowSelection writes graphState after request() accepts; canvas controlled mode does not gate it.
        assert.equal(r.paste, 'committed'); assert.deepEqual(r.after, ['a', 'a-copy']);
      } else {
        assert.equal(r.copy, 'NotAllowedError', 'denied write must reject with NotAllowedError');
        assert.match(String(r.paste), /^error:NotAllowedError/, 'denied read must reject, not paste empty');
        assert.deepEqual(r.after, ['a']); assert.equal(r.proposed, undefined);
      }
      console.log(`PASS ${label}`);
    } catch (error) { failures++; console.log(`FAIL ${label}: ${error.message}\n  ${JSON.stringify(r)}`); }
  }
  bsock.close();
  if (failures) { console.log(`${failures} clipboard permission case(s) failed.`); process.exitCode = 1; } else console.log('Clipboard permission passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
