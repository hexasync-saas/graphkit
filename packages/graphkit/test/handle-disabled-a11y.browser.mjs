import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'handle-disabled-a11y-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/handle-disabled-a11y.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="external-name">Referenced accessible name</div><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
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
  const disabled = async id => {
    const doc = await call('DOM.getDocument'); const node = await call('DOM.querySelector', { nodeId: doc.root.nodeId, selector: `[data-handle-id=${id}]` });
    assert.ok(node.nodeId); const tree = await call('Accessibility.getPartialAXTree', { nodeId: node.nodeId, fetchRelatives: false });
    return tree.nodes[0].properties?.find(p=>p.name==='disabled')?.value?.value ?? false;
  };
  assert.equal(await disabled('disabled'), true); assert.equal(await disabled('start'), false); assert.equal(await disabled('end'), false);
  await evaluate("document.querySelector('[data-handle-id=start]').click()");
  assert.equal(await disabled('disabled'), true); assert.equal(await disabled('end'), false);
  await evaluate("document.querySelector('[data-handle-id=disabled]').click()");
  assert.deepEqual(await evaluate('window.fixture.events'), ['clickConnectStart']);
  await evaluate("document.querySelector('[data-handle-id=end]').click()");
  assert.deepEqual(await evaluate('window.fixture.events'), ['clickConnectStart','connect','clickConnectEnd']);
  await evaluate('window.fixture.canvas.interaction.setFlags({nodesConnectable:false})');
  assert.equal(await disabled('start'), true); assert.equal(await disabled('end'), false);
  await evaluate("window.fixture.canvas.graphState.updateNode('c',{handles:[{id:'end',kind:'target',side:'left',connectable:false}]})");
  assert.equal(await disabled('end'), true);
  await evaluate('window.fixture.canvas.destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
