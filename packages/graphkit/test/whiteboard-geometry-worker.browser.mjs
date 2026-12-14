import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'annotation-hit-override-')); let server, chrome, socket;
try {
  const fixture = await build({ entryPoints: [resolve('packages/graphkit/test/whiteboard-geometry-worker.browser.fixture.ts')], bundle: true, platform: 'browser', format: 'iife', write: false, logLevel: 'silent' });
  const html = `<html><body>pending<script>${fixture.outputFiles[0].text}</script></body></html>`;
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/dist/')) {
      if (!/^\/dist\/[a-zA-Z0-9/_-]+\.js$/.test(path)) { res.writeHead(404); res.end(); return; }
      try { const data = await readFile(resolve('packages/graphkit/dist', path.slice(6))); res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(data); }
      catch { res.writeHead(404); res.end(); }
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("document.body?.textContent.startsWith('PASS') || document.body?.textContent.startsWith('FAIL')");
  const result = await evaluate("document.body.textContent");
  assert.ok(result.startsWith('PASS'), result); console.log(result);
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
