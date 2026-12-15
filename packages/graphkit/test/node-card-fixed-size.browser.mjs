// F21 (story 6-3): fixed-size node cards for all built-in shapes: rendered box equals declared size, outline equals box,
// card fields stay inside the outline at full and overview zoom, longer content keeps the size and reports overflow.
// Runs every variant: sizing props|style x managed|controlled x {ResizeObserver off, on, no Typed OM}.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
/** Opens one fresh Chromium page on the bundled fixture; returns CDP helpers and a close function. */
async function open(fixture, query = '', extraHead = '') {
  const profile = await mkdtemp(join(tmpdir(), 'wf-6-3-')); let server, chrome, socket;
  const close = async () => { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(r => chrome.once('exit', r)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); };
  try {
    const bundle = await build({ entryPoints: [resolve(`packages/graphkit/test/${fixture}`)], bundle: true, write: false, format: 'iife', logLevel: 'silent', jsx: 'automatic' });
    const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
    const html = `<!doctype html><html><head><style>${tokens}</style>${extraHead}</head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
    server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port;
    chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${query}`], { stdio: 'ignore' });
    const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
    let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
    socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
    let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) rej(Error(JSON.stringify(value))); else res(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
    const end = Date.now() + 15000; while ((await evaluate("document.querySelector('#result')?.textContent")) !== 'ready') { const text = await evaluate("document.querySelector('#result')?.textContent"); if (text?.startsWith('error')) throw Error(text); if (Date.now() > end) throw Error('fixture not ready'); await new Promise(r => setTimeout(r, 30)); }
    return { call, evaluate, close };
  } catch (error) { await close(); throw error; }
}
/** Runs named cases, keeping going after a failure; exits 1 when any case failed. */
async function runCases(cases) {
  const failures = [];
  for (const [name, body] of cases) { try { await body(); console.log(`PASS ${name}`); } catch (error) { failures.push(name); console.log(`FAIL ${name}: ${error.message.split('\n').slice(0, 6).join(' | ')}`); } }
  console.log(`${cases.length - failures.length}/${cases.length} passed`); if (failures.length) process.exitCode = 1;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const raf = evaluate => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
const variants = [];
for (const sizing of ['props', 'style']) for (const control of ['', '&controlled']) for (const env of ['', '&observer', '&no-typed']) variants.push(`?sizing=${sizing}${control}${env}`);
await runCases(variants.map(query => [query, async () => {
  const { evaluate, close } = await open('node-card-fixed-size.browser.fixture.ts', query);
  try {
    await raf(evaluate); await raf(evaluate);
    const check = (rows, phase, status) => { for (const r of rows) {
      // Owner ruling 16:03: the Beehexa token limit (--bh-diagram-card-width 15rem) is only the intrinsic default; a consumer
      // style width or height sizes every shape, stadium included (Vue Flow capability: the host style sizes the node).
      assert.equal(Math.round(r.w), 260, `${phase} ${r.id} width`); assert.equal(Math.round(r.h), 140, `${phase} ${r.id} height`);
      if (r.outline) { assert.ok(Math.abs(r.outline.w - r.w) < 1 && Math.abs(r.outline.h - r.h) < 1, `${phase} ${r.id} outline ${JSON.stringify(r.outline)} vs box ${r.w}x${r.h}`); }
      if (status === 'fits') for (const f of r.fields) assert.equal(f.inside, true, `${phase} ${r.id} field ${f.field} inside outline`);
      // Decision 11: onNodeContentOverflow measures every rendered built-in card, whatever sets its size (model or style).
      if (status) assert.equal(r.status, status, `${phase} ${r.id} overflow status`);
    } };
    check(await evaluate('window.fixture.read()'), 'full', 'fits');
    await evaluate('window.fixture.zoom(.5)'); await raf(evaluate); check(await evaluate('window.fixture.read()'), 'overview');
    await evaluate('window.fixture.zoom(1)'); await evaluate('window.fixture.longTitle()'); await raf(evaluate); await raf(evaluate);
    const long = await evaluate('window.fixture.read()'); check(long, 'long', 'overflow');
    assert.deepEqual(await evaluate('window.fixture.errors()'), []);
    await evaluate('window.fixture.destroy()');
  } finally { await close(); }
}]));
