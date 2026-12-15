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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/zoom-menu-tab.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const readyDeadline = Date.now() + 10000;
  while (!await evaluate('Boolean(window.zoomTabTest)')) { if (Date.now() > readyDeadline) throw Error('Fixture did not initialize'); await new Promise(resolve => setTimeout(resolve, 30)); }
  for (const mode of ['open', 'closed']) {
    assert.equal(await evaluate(`window.zoomTabTest.open('${mode}')`), 'menuitem');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: '2', code: 'Digit2', windowsVirtualKeyCode: 50 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: '2', code: 'Digit2', windowsVirtualKeyCode: 50 });
    assert.equal(await evaluate(`window.zoomTabTest.activeLabel('${mode}')`), '200 %');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    assert.deepEqual(await evaluate(`window.zoomTabTest.state('${mode}')`), { outside: true, trigger: false, expanded: 'false' });
    assert.equal(await evaluate(`window.zoomTabTest.open('${mode}')`), 'menuitem');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: 8 });
    assert.deepEqual(await evaluate(`window.zoomTabTest.state('${mode}')`), { outside: false, trigger: true, expanded: 'true' });
    await evaluate(`window.zoomTabTest.hostFocus('${mode}')`);
    assert.deepEqual(await evaluate(`window.zoomTabTest.state('${mode}')`), { outside: true, trigger: false, expanded: 'false' });
    await evaluate(`window.zoomTabTest.openLocalized('${mode}')`);
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ı', code: 'KeyI', text: 'ı' });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ı', code: 'KeyI' });
    assert.equal(await evaluate(`window.zoomTabTest.activeLabel('${mode}')`), 'Işık');
    assert.equal(await evaluate(`window.zoomTabTest.updateDuringFocus('${mode}')`), '150 %');
  }
  assert.deepEqual(await evaluate('window.zoomTabTest.trustedTabs()'), [true, true, true, true]);
  console.log('Trusted Tab and Shift+Tab, host focus and open/closed shadow passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
