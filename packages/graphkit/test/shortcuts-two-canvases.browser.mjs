import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'shortcuts-two-canvases-')); let server, chrome, socket; const failures = [];
const check = (name, fn) => { try { fn(); console.log(`PASS ${name}`); } catch (error) { failures.push(name); console.log(`FAIL ${name}\n  ${String(error.message).split('\n').slice(0, 12).join('\n  ')}`); } };
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/shortcuts-two-canvases.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent', target: 'esnext' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host"></div><pre id="result"></pre><script>window.onerror=m=>document.body.dataset.error=String(m)</script><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page' && p.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v).slice(0, 2000))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  await call('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
  { const end = Date.now() + 15000; while (await evaluate("document.querySelector('#result')?.textContent") !== 'ready') { if (Date.now() > end) throw Error('not ready: ' + await evaluate('document.body.dataset.error')); await sleep(30); } }
  const mouse = async (type, x, y, extra = {}) => call('Input.dispatchMouseEvent', { type, x, y, ...extra });
  const key = async (k, code, vk, modifiers = 0) => { const text = k.length === 1 ? k : undefined; await call('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers }); };
  const zoomKey = () => key('=', 'Equal', 187);
  const over = async name => { const r = await evaluate(`window.fixture.rect('${name}')`); await mouse('mouseMoved', r.x + 20, r.y + r.h - 20); };
  const away = async () => mouse('mouseMoved', 5, 990);
  for (const controlled of [false, true]) {
    const tag = controlled ? 'controlled' : 'managed';
    const step = async (setup, label, expect) => {
      await evaluate(`window.fixture.init(${controlled})`); await sleep(80); await setup();
      const before = await evaluate('window.fixture.read()'); await evaluate('window.fixture.clear()');
      await zoomKey(); await sleep(60);
      const after = await evaluate('window.fixture.read()');
      console.log(`  [${tag}] ${label}`, JSON.stringify({ active: before.active, before: before.zoom, after: after.zoom, log: after.log }));
      check(`${tag}: ${label}`, () => { for (const name of ['A', 'B']) assert.equal(after.zoom[name] > before.zoom[name], expect.includes(name), `${name} zoomed=${after.zoom[name] > before.zoom[name]}`); });
    };
    await step(async () => { await evaluate("window.fixture.focus('A')"); await over('B'); }, 'focus in A, pointer over B: only A handles the key', ['A']);
    await step(async () => { await evaluate("window.fixture.focusNode('B')"); await over('A'); }, 'focus on a node of B, pointer over A: only B handles the key', ['B']);
    await step(async () => { await away(); await evaluate("window.fixture.focus('A')"); await evaluate("window.fixture.focus('B')"); }, 'focus moved from A to B: only B handles the key', ['B']);
    await step(async () => { await evaluate('window.fixture.focus(null)'); await away(); }, 'focus in no canvas, pointer over none: no canvas handles the key', []);
    await step(async () => { await evaluate('window.fixture.focus(null)'); await over('B'); }, 'focus in no canvas, pointer over B: only B handles the key (source isActiveCanvas pointer fallback)', ['B']);
    // Help command routes to the focused canvas only.
    await evaluate(`window.fixture.init(${controlled})`); await sleep(80); await evaluate("window.fixture.focus('B')"); await over('A'); await evaluate('window.fixture.clear()');
    await key('?', 'Slash', 191, 8); await sleep(60);
    const help = await evaluate('window.fixture.read()');
    console.log(`  [${tag}] help`, JSON.stringify(help));
    check(`${tag}: '?' with focus in B opens help in B only`, () => { assert.equal(help.dialogs.A, false); assert.equal(help.dialogs.B, true); assert.ok(!help.log.some(l => l.startsWith('A:'))); });
    await key('Escape', 'Escape', 27); await sleep(40);
    const closed = await evaluate('window.fixture.read()');
    check(`${tag}: Escape closes B's help and leaves A untouched`, () => { assert.equal(closed.dialogs.B, false); assert.equal(closed.dialogs.A, false); });
  }
  if (failures.length) { console.log(`${failures.length} failing: ${failures.join(', ')}`); process.exitCode = 1; } else console.log('All cases pass.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
