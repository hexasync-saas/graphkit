import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw Error('Set CHROMIUM_PATH.');
const cancel = process.env.MODE === 'cancel';
const hostChange = process.env.MODE === 'host-change';
const profile = await mkdtemp(join(tmpdir(), 'workflow-intrinsic-resize-'));
let server, chrome, socket;
try {
  const fixture = resolve('packages/graphkit/test/node-shape-intrinsic-resize.browser.fixture.ts');
  const bundle = await build({ entryPoints: [fixture], bundle: true, write: false, format: 'iife' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><style>${tokens}</style>
    <div id="host" style="width:800px;height:600px"></div><script>${bundle.outputFiles[0].text}</script>`;
  server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = `${origin}/${process.env.NO_OBSERVER ? '?no-observer' : ''}`;
  chrome = spawn(executable, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, url,
  ], { stdio: 'ignore' });

  const waitFor = async (read, message) => {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      const value = await read();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw Error(message);
  };
  const debugPort = await waitFor(async () => {
    try { return Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }, 'Chromium did not start its debugging endpoint.');
  const target = await waitFor(async () => {
    const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    return pages.find(page => page.type === 'page' && page.url.startsWith(origin));
  }, 'Chromium did not open the fixture.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const listener = event => {
      const value = JSON.parse(event.data);
      if (value.id !== id) return;
      socket.removeEventListener('message', listener);
      if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value)));
      else resolve(value.result);
    };
    socket.addEventListener('message', listener);
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => (await call('Runtime.evaluate', {
    expression, awaitPromise: true, returnByValue: true,
  })).result.value;
  const settle = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');

  await waitFor(() => evaluate('Boolean(window.fixture)'), 'The canvas fixture did not mount.');
  await settle();
  const before = await evaluate('window.fixture.read()');
  assert.equal(before.widthStyle, 'max-content');
  assert.equal(before.heightStyle, 'auto');
  const start = await evaluate('window.fixture.resizePoint()');
  const end = { ...start, x: start.x + 40 };
  const touch = (type, point) => call('Input.dispatchTouchEvent', {
    type, touchPoints: point ? [{ ...point, id: 1 }] : [],
  });
  const mouse = (type, point, buttons) => call('Input.dispatchMouseEvent', {
    type, ...point, buttons, ...(type !== 'mouseMoved' && { button: 'left', clickCount: 1 }),
  });
  if (cancel) {
    await touch('touchStart', start);
    await touch('touchMove', end);
  } else {
    await mouse('mouseMoved', start, 0);
    await mouse('mousePressed', start, 1);
    await mouse('mouseMoved', end, 1);
  }
  await settle();
  const preview = await evaluate('window.fixture.read()');
  assert.equal(preview.width, before.width + 40, 'Trusted resize updates the live box.');
  if (hostChange) await evaluate("window.fixture.setHostWidth('350px')");
  if (cancel) await touch('touchCancel');
  else await mouse('mouseReleased', end, 0);
  await settle();
  const after = await evaluate('window.fixture.read()');
  assert.deepEqual(after.proposals, cancel ? [] : [preview.width]);
  assert.equal(after.graphWidth, undefined);
  assert.equal(after.graphHeight, undefined);
  if (hostChange) {
    assert.equal(after.widthStyle, '350px', 'A host style change during resize is retained.');
    assert.equal(after.width, 350);
  } else {
  assert.equal(after.widthStyle, before.widthStyle, 'The controlled node keeps the host width style.');
  assert.equal(after.heightStyle, before.heightStyle, 'The controlled node keeps the host height style.');
  assert.equal(after.width, before.width);
  assert.equal(after.height, before.height);
  assert.equal(after.outlineWidth, before.outlineWidth);
  assert.equal(after.outlineHeight, before.outlineHeight);
  }
  await evaluate('window.fixture.destroy()');
  console.log(hostChange ? 'Controlled resize preserves the host style change.' : 'Controlled resize returns the shaped card to its intrinsic size.');
} finally {
  socket?.close();
  if (chrome && chrome.exitCode === null) {
    const exited = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await exited;
  }
  server?.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
