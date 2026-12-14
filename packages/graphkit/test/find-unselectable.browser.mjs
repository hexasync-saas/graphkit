import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/find-unselectable.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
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
  const mode = process.env.MODE || 'node';
  if (mode === 'culling') await wait('window.fixture.isCulled()');
  await evaluate("document.querySelector('.graphkit-canvas').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: '/', code: 'Slash', text: '/' });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: '/', code: 'Slash' });
  await wait("document.querySelector('[data-workflow-find] input') && !document.querySelector('[data-workflow-find]').hidden");
  await call('Input.insertText', { text: 'Locked' });
  if (mode === 'reentry') await evaluate('window.fixture.arm()');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' });
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' });
  if (mode.startsWith('reveal')) await evaluate(`window.fixture.complete('${mode === 'reveal-proposed' ? 'proposed' : 'committed'}')`);
  if (mode !== 'reject' && mode !== 'reveal-proposed') await wait('!window.fixture.state().open');
  else await new Promise(resolve => setTimeout(resolve, 30));
  const state = await evaluate('window.fixture.state()');
  if (mode === 'reject' || mode === 'reveal-proposed') {
    assert.equal(state.open, true); assert.equal(state.viewport.x, 0); assert.deepEqual(state.selected, ['anchor']);
    if (mode === 'reject') assert.equal(state.proposals, 1);
  } else {
    assert.equal(state.open, false); assert.notEqual(state.viewport.x, 0);
    assert.deepEqual(state.selected, mode === 'reentry' ? ['next'] : ['anchor']); assert.equal(state.proposals, 0);
    if (mode === 'nonfocus' || mode === 'reentry') assert.equal(state.active, 'root'); else assert.equal(state.active, 'locked');
    if (mode === 'nonfocus') {
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
      assert.deepEqual((await evaluate('window.fixture.state()')).selected, ['next']);
      assert.equal(await evaluate('window.fixture.direct()'), true); assert.equal((await evaluate('window.fixture.state()')).active, 'locked');
    }
    if (mode === 'reentry') {
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' });
      assert.deepEqual((await evaluate('window.fixture.state()')).commands, []);
    }
  }
  await evaluate('window.fixture.destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
