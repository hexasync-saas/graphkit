// Shared Chromium/CDP runner for Story 6.3 s63-* fixtures. Fixture writes JSON to #result.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
export async function runFixture(fixture, query = '') {
  const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
  const profile = await mkdtemp(join(tmpdir(), 's63-')); let server, chrome, socket;
  try {
    const bundle = await build({ entryPoints: [resolve(`packages/graphkit/test/${fixture}`)], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
    const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
    const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px;position:relative"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
    server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); });
    await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
    chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?${query}`], { stdio: 'ignore' });
    const deadline = Date.now() + 15000; let debug;
    while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
    let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
    socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
    let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    // Single awaited promise in the page (no polling): the fixture exposes window.done.
    for (;;) { if (await evaluate('typeof window.done')==='object') break; if (Date.now() > deadline) throw Error('fixture did not start'); await new Promise(r => setTimeout(r, 50)); }
    return JSON.parse(await (await call('Runtime.evaluate', { expression: 'window.done', awaitPromise: true, returnByValue: true })).result.value);
  } finally { socket?.close(); if (chrome && chrome.exitCode === null) { const ex = new Promise(r => chrome.once('exit', r)); chrome.kill(); await ex; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
}
