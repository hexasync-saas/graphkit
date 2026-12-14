// F23 (story 6-3): responsive detail-panel surface variables across widths, and the close-button focus case repeated to find the intermittent cause.
// Run from repo root: CHROMIUM_PATH=... node packages/graphkit/test/detail-panel-responsive.browser.mjs  (FOCUS_RUNS=N, default 20)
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
const F = 'detail-panel-responsive.browser.fixture.ts';
const size = (call, width) => call('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
const surfaceCase = (name, body) => [name, async () => { const page = await open(F, '?part=surface'); try { await body(page); assert.deepEqual((await page.evaluate('window.fixture.read()')).errors, []); } finally { await page.close(); } }];
const settle = async evaluate => { await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'); return evaluate('window.fixture.read()'); };
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 0.01, `${label}: ${actual} !== ${expected}`);
const RUNS = Number(process.env.FOCUS_RUNS ?? 20);
await runCases([
  // Beehexa app-frame: drawer/modal below --bh-breakpoint-lg, 4/12 from lg, 3/12 from xl (L2065).
  surfaceCase('widths 800/1024/1200/1440/1600 follow lg/xl breakpoints and column tokens', async ({ call, evaluate }) => {
    const seen = {};
    for (const width of [800, 1023, 1024, 1200, 1439, 1440, 1600]) {
      await size(call, width); const r = await settle(evaluate); seen[width] = r;
      if (width < 1024) { assert.equal(r.modal, true, `${width} modal`); assert.equal(r.position, 'fixed'); near(r.dialogWidth, width, `${width} full width`); }
      else { assert.equal(r.modal, false, `${width} inline`); near(r.ratio, width >= 1440 ? 3 / 12 : 4 / 12, `${width} span`); assert.equal(r.insets.at(-1), Math.round(r.dialogWidth), `${width} panelInset`); }
    }
    console.log('  widths', Object.fromEntries(Object.entries(seen).map(([w, r]) => [w, { modal: r.modal, ratio: r.ratio && +r.ratio.toFixed(4), inset: r.insets.at(-1) }])));
  }),
  surfaceCase('host --bh-layout-panel-columns-default/large override spans live', async ({ call, evaluate }) => {
    await size(call, 1200); await evaluate("window.fixture.setVar('--bh-layout-panel-columns-default','6')"); near((await settle(evaluate)).ratio, 6 / 12, 'default 6');
    await size(call, 1600); await evaluate("window.fixture.setVar('--bh-layout-panel-columns-large','2')"); near((await settle(evaluate)).ratio, 2 / 12, 'large 2');
    const r = await settle(evaluate); assert.equal(r.insets.at(-1), Math.round(r.dialogWidth), 'panelInset follows the host span');
  }),
  surfaceCase('host --bh-breakpoint-lg/xl override is honoured on the next window resize', async ({ call, evaluate }) => {
    await size(call, 1200); await evaluate("window.fixture.setVar('--bh-breakpoint-lg','1300px')");
    const before = await settle(evaluate); console.log('  breakpoint changed without resize: modal =', before.modal, '(no assertion; see ledger)');
    await size(call, 1201); assert.equal((await settle(evaluate)).modal, true, 'below host lg -> modal');
    await evaluate("window.fixture.setVar('--bh-breakpoint-xl','1301px')"); await size(call, 1350); const r = await settle(evaluate); assert.equal(r.modal, false); near(r.ratio, 3 / 12, 'above host xl -> large span');
  }),
  // Focus: L2070 intermittent 0px offset. Path A = mouse click then programmatic focus() (heuristic: not :focus-visible). Path B = trusted Shift+Tab.
  ['focus close button: trusted Shift+Tab is :focus-visible with host offset, ' + RUNS + ' fresh pages', async () => {
    const tally = { keyboard: {}, programmaticAfterMouse: {}, programmaticNoInput: {} };
    const bump = (bucket, s) => { const k = `visible=${s.visible} offset=${s.computedOffset}`; bucket[k] = (bucket[k] ?? 0) + 1; };
    const keyboardFailures = [];
    for (let i = 0; i < RUNS; i++) {
      const { call, evaluate, close } = await open(F, '?part=focus');
      try {
        const noInput = (await evaluate('window.fixture.focusCloseProgrammatically(), window.fixture.closeState()')); bump(tally.programmaticNoInput, noInput); await evaluate('window.fixture.blurAll()');
        const p = await evaluate('window.fixture.formButton()');
        await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 }); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 });
        const afterMouse = await evaluate('window.fixture.focusCloseProgrammatically(), window.fixture.closeState()'); bump(tally.programmaticAfterMouse, afterMouse);
        await evaluate('window.fixture.focusForm()');
        await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', modifiers: 8 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', modifiers: 8 });
        const keyboard = await evaluate('window.fixture.closeState()'); bump(tally.keyboard, keyboard);
        if (!(keyboard.active && keyboard.visible && keyboard.computedOffset === '4px' && keyboard.computedWidth === '3px')) keyboardFailures.push({ run: i, keyboard });
      } finally { await close(); }
    }
    console.log('  focus tally', JSON.stringify(tally));
    assert.deepEqual(keyboardFailures, []);
  }],
]);
