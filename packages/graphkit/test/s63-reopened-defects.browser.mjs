// Story 6.3 reopened defects, with trusted input. Run from the repository root with CHROMIUM_PATH set.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 's63-reopened-')); let server; let chrome; let socket; let passed = 0; const failures = [];
const check = async (name, run) => { try { await run(); passed++; } catch (error) { failures.push(`${name}: ${error.message.replace(/\s*\n\s*/g, ' ')}`); } };
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/s63-reopened-defects.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:1400px;height:520px;position:absolute;left:100px;top:100px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_, response) => { response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); response.end(html); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1600,900', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; const wait = () => new Promise(done => setTimeout(done, 50)); let debug; let target;
  while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await wait(); } } assert.ok(debug, 'Chromium did not open its debugging endpoint.');
  while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await wait(); } assert.ok(target, 'The fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((done, fail) => { socket.addEventListener('open', done, { once: true }); socket.addEventListener('error', fail, { once: true }); });
  let sequence = 0; const call = (method, params = {}) => new Promise((done, fail) => { const id = ++sequence; const listen = message => { const value = JSON.parse(message.data); if (value.id !== id) return; socket.removeEventListener('message', listen); if (value.error || value.result.exceptionDetails) fail(Error(JSON.stringify(value.error ?? value.result.exceptionDetails.exception?.description))); else done(value.result); }; socket.addEventListener('message', listen); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  while (!await evaluate('!!window.fixture')) { if (Date.now() > deadline) throw Error('The fixture did not start.'); await wait(); }
  const mouse = (type, point, buttons) => call('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const touch = (type, point) => call('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  const outside = { x: 40, y: 700 }; const state = () => evaluate('window.fixture.state()');
  const connection = async mode => { await evaluate(`window.fixture.connection(${JSON.stringify(mode)})`); return evaluate('window.fixture.points()'); };

  for (const mode of ['plain', 'closed shadow']) {
    await check(`${mode}: first move outside starts, return connects`, async () => {
      const points = await connection(mode); await mouse('mousePressed', points.out, 1); await mouse('mouseMoved', outside, 1); assert.equal((await state()).started, true, 'not started');
      await mouse('mouseMoved', points.in, 1); await mouse('mouseReleased', points.in, 0); const end = await state(); assert.equal(end.active, false); assert.equal(end.edges, 1); assert.equal(end.ends, 1); assert.equal(end.starts, 1);
    });
    await check(`${mode}: release outside ends, return without a button starts nothing`, async () => {
      const points = await connection(mode); await mouse('mousePressed', points.out, 1); await mouse('mouseMoved', outside, 1); await mouse('mouseReleased', outside, 0);
      assert.equal((await state()).active, false, 'still active'); await mouse('mouseMoved', points.in, 0); await mouse('mouseMoved', points.out, 0); const end = await state(); assert.equal(end.active, false); assert.equal(end.edges, 0); assert.equal(end.ends, 1);
    });
    await check(`${mode}: a drag that stays inside connects once`, async () => {
      const points = await connection(mode); await mouse('mousePressed', points.out, 1); await mouse('mouseMoved', { x: points.out.x + 60, y: points.out.y }, 1); await mouse('mouseMoved', points.in, 1); await mouse('mouseReleased', points.in, 0);
      const end = await state(); assert.equal(end.active, false); assert.equal(end.edges, 1); assert.equal(end.ends, 1); assert.equal(end.starts, 1);
    });
  }
  await check('a release the page never saw starts nothing on return', async () => {
    const points = await connection('plain'); await mouse('mousePressed', points.out, 1); await mouse('mouseMoved', { x: points.out.x + 80, y: points.out.y + 80 }, 0);
    const end = await state(); assert.equal(end.everStarted, false, 'started without a button'); assert.equal(end.active, false); await mouse('mouseReleased', points.out, 0);
  });
  await check('a button inside a handle keeps its click', async () => {
    const points = await connection('button'); await mouse('mousePressed', points.out, 1); await mouse('mouseReleased', points.out, 0); const end = await state(); assert.equal(end.clicked, 1); assert.equal(end.edges, 0);
  });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true });
  for (const mode of ['plain', 'vue-flow touch']) await check(`touch, ${mode}: leaving the canvas starts, lifting outside ends`, async () => {
    const points = await connection(mode); await touch('touchStart', points.out); await touch('touchMove', outside); assert.equal((await state()).started, true, 'not started'); await touch('touchEnd'); const end = await state(); assert.equal(end.active, false); assert.equal(end.edges, 0); assert.equal(end.ends, 1);
  });
  await call('Emulation.setTouchEmulationEnabled', { enabled: false });

  for (const name of await evaluate('window.fixture.gripCases')) await check(`grip, ${name}: both grips can be pressed`, async () => {
    const list = await evaluate(`window.fixture.grip(${JSON.stringify(name)})`); assert.equal(list.length, 2);
    for (const grip of list) assert.equal(grip.hit, true, `${grip.endpoint} grip lies under ${grip.under}`);
    if (name === 'forward') for (const grip of list) assert.ok(grip.offRoute < .6, `${grip.endpoint} left the route by ${grip.offRoute}`);
  });
  await check('grip: a loop-back source can be dragged to another node', async () => {
    const list = await evaluate("window.fixture.grip('loopback')"); const to = await evaluate("window.fixture.handle('c','out')"); const from = list.find(grip => grip.endpoint === 'source').point;
    await mouse('mousePressed', from, 1); await mouse('mouseMoved', { x: from.x - 60, y: from.y + 60 }, 1); await mouse('mouseMoved', to, 1); await mouse('mouseReleased', to, 0); assert.deepEqual(await evaluate('window.fixture.edge()'), { source: 'c', target: 'b' });
  });

  for (const zoom of [1, .5]) {
    const cards = new Map((await evaluate(`window.fixture.stadium(${zoom})`)).map(card => [card.id, card]));
    for (const id of ['long', 'very-long', 'two-lines', 'padded', 'short']) await check(`stadium, ${id} at zoom ${zoom}: text stays inside the outline`, () => {
      const card = cards.get(id); assert.equal(card.detail, zoom === 1 ? 'full' : 'overview'); assert.equal(card.clipped, false); assert.ok(card.lines >= (id === 'short' ? 1 : 2)); assert.equal(card.crossing, 0, `${card.crossing} glyph corners cross`); if (zoom === 1) assert.equal(card.advisory, 'fits');
    });
    await check(`stadium, short title at zoom ${zoom}: no added padding`, () => assert.deepEqual(cards.get('short').padding, [0, 0]));
    for (const id of ['host-height', 'host-style']) await check(`stadium, ${id} at zoom ${zoom}: the host size is kept`, () => { const card = cards.get(id); assert.equal(card.height, 90); assert.deepEqual(card.padding, [0, 0]); });
  }
  for (const failure of failures) console.log(`FAIL ${failure}`);
  console.log(`Story 6.3 reopened defects: ${passed} passed, ${failures.length} failed.`); process.exitCode = failures.length ? 1 : 0;
} finally {
  socket?.close(); if (chrome && chrome.exitCode === null) { const exit = new Promise(done => chrome.once('exit', done)); chrome.kill(); await exit; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
