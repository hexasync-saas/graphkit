import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'annotation-hit-override-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/annotation-hit-override.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  for (const [scenario, zoom] of [['escape', 1], ['veto', 1], ['commit', 1], ['controlled', 1], ['commit', 0.5], ['controlled', 2]]) {
    await evaluate(`window.fixture.init(${scenario === 'controlled'},${scenario !== 'veto'},${zoom})`);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    const start = await evaluate('window.fixture.point(330,70)'); const end = await evaluate('window.fixture.point(330,230)');
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: start.x, y: start.y });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: start.x, y: start.y, button: 'left', buttons: 1, clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: end.x, y: end.y, button: 'left', buttons: 1 });
    await wait('window.fixture.read().previewIds.includes("dot")');
    const preview = await evaluate('window.fixture.read()');
    assert.deepEqual(preview.nodes, ['dot']); assert.ok(preview.trusted > 0); assert.ok(preview.calls.some(call => call.phase === 'preview' && call.matched && call.radius === 2 / zoom));
    if (scenario === 'escape') {
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    } else await evaluate('window.fixture.final()');
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: end.x, y: end.y, button: 'left', buttons: 0, clickCount: 1 });
    await wait('Boolean(window.fixture.read().outcome)');
    const result = await evaluate('window.fixture.read()'); assert.equal(result.error, ''); assert.deepEqual(result.previewIds, []);
    assert.equal(result.outcome, scenario === 'commit' ? 'committed' : scenario === 'controlled' ? 'proposed' : 'cancelled', scenario);
    assert.deepEqual(result.nodes, scenario === 'commit' ? [] : ['dot'], scenario);
    if (scenario === 'escape') { assert.equal(result.confirmations, 0); assert.ok(!result.calls.some(call => call.phase === 'final')); }
    else { assert.equal(result.confirmations, 1); const seenPreview = result.calls.find(call => call.phase === 'preview' && call.matched); const seenFinal = result.calls.find(call => call.phase === 'final' && call.matched); assert.ok(seenFinal && seenFinal.radius === 2 / zoom); assert.deepEqual({ from: seenFinal.from, to: seenFinal.to }, { from: seenPreview.from, to: seenPreview.to }); }
    if (scenario === 'controlled') assert.ok(result.proposals > 0);
    await evaluate('window.fixture.destroy()');
  }
  console.log('Chromium trusted-pointer annotation host predicate: preview, Escape, veto, commit and controlled proposal at multiple zoom levels passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
