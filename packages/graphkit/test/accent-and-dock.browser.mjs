// Run from the repository root: CHROMIUM_PATH=<chrome> node packages/graphkit/test/accent-and-dock.browser.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'graphkit-accent-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/accent-and-dock.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html data-theme="light"><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:900px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const ready = Date.now() + 15000; while (await evaluate("document.querySelector('#result')?.textContent") !== 'ready') { if (Date.now() > ready) throw Error('Fixture not ready.'); await new Promise(resolve => setTimeout(resolve, 30)); }
  const keys = ['edge', 'edgeActive', 'dockSelected', 'traceBar', 'minimap', 'tileFg', 'tileBg', 'nodeRing'];

  // Item 5: with --graphkit-accent unset every default resolves to its design token, as before.
  const tokens0 = await evaluate('window.fixture.tokens()'); const unset = await evaluate('window.fixture.read()'); if (process.env.DEBUG) console.log(JSON.stringify({ tokens0, unset }));
  for (const key of keys) assert.equal(unset[key], tokens0[key], `${key} keeps its token with the accent unset`);
  assert.equal(await evaluate('window.fixture.exported([200, 10, 120])'), 0, 'no accent ink in an export with the accent unset');

  // With the accent set, all seven follow it; the tile background is a 15 % tint of it.
  const accent = 'rgb(200, 10, 120)';
  await evaluate(`window.fixture.set('--graphkit-accent', '${accent}')`); const set = await evaluate('window.fixture.read()'); if (process.env.DEBUG) console.log(JSON.stringify({ set, exported: await evaluate('window.fixture.exported([200, 10, 120])') }));
  for (const key of keys.filter(key => key !== 'tileBg')) assert.equal(set[key], accent, `${key} follows the accent`);
  assert.equal(set.tileBg, await evaluate(`window.fixture.mix('${accent}')`), 'tile background is the 15 % accent tint');
  assert.notEqual(set.tileBg, tokens0.tileBg);
  // PNG export reads computed styles, so the accent reaches the exported pixels.
  assert.ok(await evaluate('window.fixture.exported([200, 10, 120])') > 20, 'export captures the accent ink');

  // Each specific variable still wins over the accent.
  const specific = { edge: '--graphkit-edge', edgeActive: '--graphkit-edge-active', dockSelected: '--graphkit-dock-fg-selected', traceBar: '--graphkit-trace-bar-accent', minimap: '--graphkit-minimap-selected', tileFg: '--graphkit-card-tile-fg', tileBg: '--graphkit-card-tile-bg', nodeRing: '--graphkit-selection-ring' };
  for (const name of Object.values(specific)) await evaluate(`window.fixture.set('${name}', 'rgb(1, 2, 3)')`);
  const overridden = await evaluate('window.fixture.read()');
  for (const key of keys) assert.equal(overridden[key], 'rgb(1, 2, 3)', `${specific[key]} wins over the accent`);
  for (const name of Object.values(specific)) await evaluate(`window.fixture.unset('${name}')`);

  // High contrast still wins where it did: resting edge, selected dock button and tile icon ink.
  await evaluate('window.fixture.contrast(true)'); const contrast = await evaluate('window.fixture.read()'); const text = tokens0.text;
  assert.equal(contrast.edge, text); assert.equal(contrast.dockSelected, text); assert.equal(contrast.tileFg, text);
  for (const key of ['edgeActive', 'traceBar', 'minimap', 'nodeRing']) assert.equal(contrast[key], accent, `${key} has no contrast role, as before`);
  await evaluate('window.fixture.contrast(false)'); await evaluate("window.fixture.unset('--graphkit-accent')");
  const restored = await evaluate('window.fixture.read()'); for (const key of keys) assert.equal(restored[key], tokens0[key], `${key} restored`);

  // Item 2: hidden dock actions leave the tab order; fullscreen and export are mounted in Chromium.
  const font = await evaluate('window.fixture.traceFont()'); if (process.env.DEBUG) console.log(JSON.stringify(font));
  assert.equal(font.bar, font.label, 'the trace bar uses the beehexa.design label font'); assert.notEqual(font.bar, font.page, 'the trace bar does not inherit the host page font');
  assert.deepEqual(await evaluate('window.fixture.dock()'), ['hidden', 'shown', 'shown', 'shown']);
  assert.notEqual(await evaluate("window.fixture.focusAction('resetView')"), 'resetView', 'a button hidden at creation cannot take focus');
  await evaluate("window.fixture.canvas.setControlsPolicy({ showResetView: true, showFullscreen: false })");
  assert.deepEqual(await evaluate('window.fixture.dock()'), ['shown', 'shown', 'hidden', 'shown']);
  assert.notEqual(await evaluate("window.fixture.focusAction('fullscreen')"), 'fullscreen', 'a button hidden at runtime cannot take focus');
  assert.equal(await evaluate("window.fixture.focusAction('relayout')"), 'relayout');
  const tab = async () => { for (const type of ['rawKeyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); return evaluate("document.activeElement?.getAttribute('data-workflow-viewer-action') ?? null"); };
  assert.equal(await tab(), 'exportPng', 'Tab skips the hidden fullscreen button');
  await evaluate("window.fixture.canvas.setControlsPolicy({ showFullscreen: true })");
  assert.equal(await evaluate("window.fixture.focusAction('relayout')"), 'relayout'); assert.equal(await tab(), 'fullscreen', 'a shown button is back in the tab order');

  // Item 4: edgePresentation.reducedMotion keeps that canvas's edges still; the other canvas still animates.
  const motion = await evaluate('window.fixture.motion()');
  assert.equal(motion.still, 'none'); assert.equal(motion.pauseHidden, true); assert.equal(motion.moving, 'wf-edge-dash');
  await evaluate('window.fixture.destroy()');
  console.log('Accent, dock action visibility and static edges passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
