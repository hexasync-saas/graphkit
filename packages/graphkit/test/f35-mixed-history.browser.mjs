import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-f35-')); let server, chrome, socket;
try {
  const bundle = await build({entryPoints: [resolve('packages/graphkit/test/f35-mixed-history.browser.fixture.ts')],bundle:true,write:false,format:'iife',logLevel:'silent'});
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html data-mode="${process.env.MODE ?? 'managed'}"><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png' || req.url === '/replacement.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'" }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const o = JSON.parse(await evaluate("document.querySelector('#result').textContent")); if (process.env.DEBUG) console.log(JSON.stringify(o));
  assert.equal(o.error, undefined, o.error);
  const at = (graph, id) => graph.nodes.find(node => node.id === id);
  // Copy is not an edit: nothing to undo or redo, graph unchanged.
  assert.deepEqual(o.copy.graph, o.s0); assert.equal(o.copy.undo.outcome, 'empty'); assert.equal(o.copy.redo.outcome, 'empty'); assert.deepEqual(o.copy.undo.graph, o.s0);
  // Nested paste: group copy with both children parented to it, and the inner edge rewired.
  assert.equal(o.pasted, o.mode === 'managed' ? 'committed' : 'proposed'); assert.equal(o.pasteCommit, true);
  assert.equal(at(o.s1, 'a-copy')?.parentId, 'g-copy'); assert.equal(at(o.s1, 'b-copy')?.parentId, 'g-copy'); assert.deepEqual({ x: at(o.s1, 'g-copy').x, y: at(o.s1, 'g-copy').y }, { x: 40, y: 340 }); assert.ok(o.s1.edges.includes('e-copy:a-copy>b-copy'));
  const expected = o.mode === 'managed' ? 'committed' : 'proposed';
  const step = (name, before, after) => { assert.equal(o[name].undo.outcome, expected, `${name} undo`); assert.deepEqual(o[name].undo.graph, before, `${name} undo graph`); assert.equal(o[name].redo.outcome, expected, `${name} redo`); assert.deepEqual(o[name].redo.graph, after, `${name} redo graph`); };
  step('paste', o.s0, o.s1);
  // Align left inside the pasted group: both children share the left edge; nothing else moved.
  assert.equal(o.alignOutcome, expected); assert.equal(o.alignCommit, true); assert.equal(at(o.s2, 'a-copy').x, at(o.s2, 'b-copy').x); assert.notDeepEqual(o.s2, o.s1);
  for (const id of ['g', 'a', 'b', 'c', 'g-copy']) assert.deepEqual(at(o.s2, id), at(o.s1, id), `align moved ${id}`);
  step('align', o.s1, o.s2);
  // Keyboard move: both selected children move right by the same step.
  assert.equal(o.overlay, true); assert.equal(o.moveCommit, true);
  const dy = at(o.s3, 'a-copy').y - at(o.s2, 'a-copy').y; assert.equal(dy, 1, `move dy ${dy}`); assert.equal(at(o.s3, 'b-copy').y - at(o.s2, 'b-copy').y, dy); for (const id of ['g', 'a', 'b', 'c', 'g-copy']) assert.deepEqual(at(o.s3, id), at(o.s2, id), `move moved ${id}`);
  step('move', o.s2, o.s3);
  // The whole chain: undo to the start, redo to the end, one step at a time.
  assert.deepEqual(o.chainUndo.map(item => item.graph), [o.s2, o.s1, o.s0, o.s0]); assert.deepEqual(o.chainUndo.map(item => item.outcome), [expected, expected, expected, 'empty']);
  assert.deepEqual(o.chainRedo.map(item => item.graph), [o.s1, o.s2, o.s3, o.s3]); assert.deepEqual(o.chainRedo.map(item => item.outcome), [expected, expected, expected, 'empty']);
  console.log(`F35 mixed history ${o.mode} passed.`);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
