import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'edge-toolbar-missing-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/edge-toolbar-missing.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const html = `<!doctype html><html><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 8000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(window.fixture && document.querySelector('[data-workflow-control-key=edge-toolbar] button'))");
  const read = `(() => { const w=document.querySelector('[data-workflow-control-key=edge-toolbar]'); const b=w.querySelector('button'); const r=b.getBoundingClientRect(); return { text:b.textContent, hidden:w.hidden, left:w.style.left, top:w.style.top, width:r.width, x:r.x, y:r.y }; })()`;
  let initial = await evaluate(read); assert.equal(initial.text, 'Missing'); assert.equal(initial.left, '260px'); assert.equal(initial.top, '100px'); assert.equal(initial.hidden, false);
  await evaluate("window.fixture.canvas.graphState.addEdge({id:'later',source:'a',target:'b',label:'Present',selected:true})"); await wait(`(${read}).text === 'Present'`);
  await evaluate("window.fixture.canvas.graphState.removeEdge('later')"); await wait(`(${read}).text === 'Missing' && !(${read}).hidden`);
  await evaluate('window.fixture.canvas.setViewport({x:20,y:10,zoom:2})'); await wait(`Math.abs((${read}).width-${initial.width})<1`); assert.equal((await evaluate(read)).left, '260px');
  await evaluate("document.querySelector('[data-workflow-control-key=edge-toolbar] button').focus();window.fixture.binding.setOptions({anchor:{x:260,y:100},visible:false})"); await wait(`(${read}).hidden`); assert.notEqual(await evaluate("document.activeElement?.textContent"), 'Missing');
  await evaluate('window.fixture.canvas.destroy();window.fixture.binding.destroy()'); assert.equal(await evaluate('window.fixture.disposed'), 1); console.log('Missing edge toolbar lifecycle, zoom and focus passed in Chromium.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
