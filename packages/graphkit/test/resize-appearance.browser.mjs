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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/resize-appearance.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens} .class-only-handle{background:purple;border-radius:50%} .class-only-line{border-color:teal}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${process.env.MODE ?? ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  const read = async () => await evaluate('window.fixture.read()');
  let state = await read(); assert.equal(state.color, 'rgb(255, 165, 0)'); assert.equal(state.radius, '50%'); assert.equal(state.baseBackground, 'rgba(0, 0, 0, 0)'); assert.equal(state.lines.length, 4);
  for (const line of state.lines) { assert.equal(line.color, 'rgb(0, 0, 255)'); assert.equal(line.pointer, 'none'); assert.ok(line.width > 0 && line.height > 0); }
  if (process.env.MODE !== 'controlled') { const width=state.visualWidth; await evaluate('window.fixture.zoom(.5)'); state=await read(); assert.ok(Math.abs(state.visualWidth-width)<1, 'visual retains its screen size when zooming out'); await evaluate('window.fixture.zoom(1)'); state=await read(); }
  const point = state.point; const mouse = async (type, x, y, buttons) => call('Input.dispatchMouseEvent', {type, x, y, buttons, button:'left', clickCount:1});
  await mouse('mouseMoved', point.x, point.y, 0); await mouse('mousePressed', point.x, point.y, 1); await mouse('mouseMoved', point.x+30, point.y, 1); await mouse('mouseReleased', point.x+30, point.y, 0);
  state=await read(); assert.equal(state.width, process.env.MODE === 'controlled' ? 200 : 230, 'resize respects graph ownership'); if (process.env.MODE === 'controlled') assert.ok(state.proposals > 0, 'controlled resize proposes changes');
  await evaluate('window.fixture.update()'); state=await read(); assert.equal(state.color, 'rgb(0, 128, 0)'); assert.ok(state.lines.every(line=>line.color === 'rgb(0, 128, 0)'));
  await evaluate('window.fixture.setClassOnly()'); state=await read(); assert.equal(state.color, 'rgb(128, 0, 128)'); assert.equal(state.radius, '50%'); assert.ok(state.lines.every(line=>line.color === 'rgb(0, 128, 128)'));
  await evaluate('window.fixture.clear()'); state=await read(); assert.equal(state.color,null); assert.notEqual(state.baseBackground, 'rgba(0, 0, 0, 0)'); assert.equal(state.lines.length,0);
  await evaluate('window.fixture.destroy()'); console.log('Resize appearance updates while pointer resizing remains functional.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
