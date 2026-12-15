// F17 (story 6-3): Vue and React renderers (node, edge, edge-label, handle) mount and unmount repeatedly via setGraph,
// type replacement and canvas destroy/recreate. Asserts every framework effect is cleaned up and that global listeners,
// observers and intervals return to the pre-canvas baseline. Managed and controlled. CYCLES=N (default 5).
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
const CYCLES = Number(process.env.CYCLES ?? 5);
const balanced = (l, fw, where) => {
  assert.equal(l.effects.renderer.disposed, l.effects.renderer.mounted, `${where}: every mounted renderer disposed ${JSON.stringify(l.effects.renderer)}`);
  assert.equal(l.effects[fw].cleanups, l.effects[fw].mounts, `${where}: every ${fw} effect cleaned ${JSON.stringify(l.effects[fw])}`);
  if (fw === 'vue') assert.equal(l.effects.vue.watchers, 0, `${where}: vue watchers stopped`);
  assert.equal(l.mountedFw, 0, `${where}: no framework DOM left`);
};
const atBaseline = (l, base, where) => {
  assert.deepEqual(l.byType, base.byType, `${where}: global listeners back to baseline`);
  assert.deepEqual(l.observers, base.observers, `${where}: observers back to baseline`);
  assert.equal(l.intervals, base.intervals, `${where}: intervals back to baseline`);
};
const cases = [];
for (const fw of ['vue', 'react']) for (const mode of ['managed', 'controlled']) cases.push([`${fw} ${mode}`, async () => {
  const { evaluate, close } = await open('renderer-effect-cleanup.browser.fixture.ts', mode === 'controlled' ? '?controlled' : '');
  try {
    const frames = () => evaluate('window.fixture.frames()'); const live = () => evaluate('window.fixture.live()');
    await frames(); const base = await live();
    for (let cycle = 0; cycle < CYCLES; cycle++) {
      await evaluate(`window.fixture.create('${fw}', 8)`); await frames();
      const up = await live(); assert.ok(up.mountedFw >= 8 + 7, `cycle ${cycle}: renderers mounted (${up.mountedFw})`); assert.ok(up.effects[fw].mounts > up.effects[fw].cleanups, 'effects active');
      // Instrumentation sanity: the live state is visible to the counters (otherwise a baseline match proves nothing).
      assert.ok((up.byType['window:resize'] ?? 0) > (base.byType['window:resize'] ?? 0), 'resize listeners counted'); assert.ok((up.observers.ResizeObserver ?? 0) > (base.observers.ResizeObserver ?? 0), 'observers counted'); assert.ok(up.intervals > base.intervals, 'intervals counted');
      for (let i = 0; i < CYCLES; i++) {
        await evaluate(`window.fixture.setCount('${fw}', 0)`); await frames(); balanced(await live(), fw, `cycle ${cycle} empty ${i}`);
        await evaluate(`window.fixture.setCount('${fw}', 8)`); await frames();
      }
      await evaluate(`window.fixture.swapType('${fw}', 'plain')`); await frames();
      const swapped = await live(); assert.equal(swapped.effects.renderer.mounted - swapped.effects.renderer.disposed, swapped.mountedFw, `cycle ${cycle}: live renderers equal framework DOM after type swap`);
      await evaluate('window.fixture.destroy()'); await frames();
      const down = await live(); balanced(down, fw, `cycle ${cycle} destroyed`);
      // react-dom installs one 'selectionchange' listener per document on its first root and never removes it (library singleton, not per mount); it must not grow.
      const expected = fw === 'react' ? { ...base, byType: { ...base.byType, 'document:selectionchange': (base.byType['document:selectionchange'] ?? 0) + 1 } } : base;
      atBaseline(down, expected, `cycle ${cycle} destroyed`);
      assert.deepEqual(down.errors, []); assert.equal(down.rendererErrors, 0);
    }
    const end = await live(); console.log(`  ${fw} ${mode}: renderers mounted/disposed ${end.effects.renderer.mounted}/${end.effects.renderer.disposed}, effects ${JSON.stringify(end.effects[fw])}, listeners ${end.listeners}/${base.listeners}`);
  } finally { await close(); }
}]);
await runCases(cases);
