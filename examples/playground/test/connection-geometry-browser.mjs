import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable && !process.argv.includes('--serve'))
  throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-connection-geometry-'));
let server;
let chrome;
let socket;
let chromeError;
try {
  const bundle = await build({
    entryPoints: [join(root, 'test/connection-geometry-browser-fixture.ts')],
    outfile: join(root, 'test/connection-geometry-browser-fixture.js'),
    bundle: true,
    format: 'esm',
    write: false,
    logLevel: 'silent',
    alias: {
      '@beehexa/graphkit/theme.css': join(
        root,
        '../../packages/graphkit/styles/theme.css',
      ), '@beehexa/graphkit': join(
        root,
        '../../packages/graphkit/src/index.ts',
      ),
    },
  });
  const files = new Map(
    bundle.outputFiles.map((file) => [
      `/dist/${basename(file.path)}`,
      file.contents,
    ]),
  );
  files.set(
    '/',
    '<!doctype html><html><head><link rel="stylesheet" href="/dist/connection-geometry-browser-fixture.css"></head><body><main id="canvas-a" style="width:800px;height:350px"></main><main id="canvas-b" style="width:800px;height:350px"></main><div style="height:1200px"></div><script type="module" src="/dist/connection-geometry-browser-fixture.js"></script></body></html>',
  );
  server = createServer((request, response) => {
    const path =
      request.url === '/canvas-connection-observer.html' ? '/' : request.url;
    const content = files.get(path);
    if (!content) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      'content-type':
        path === '/'
          ? 'text/html; charset=utf-8'
          : path.endsWith('.css')
            ? 'text/css'
            : 'text/javascript',
    });
    response.end(content);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(
      `Canvas connection observer demo: http://127.0.0.1:${serverPort}/`,
    );
    await new Promise((resolve) => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  } else {
    chrome = spawn(
      executable,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--remote-debugging-port=0',
        `--user-data-dir=${userDataDir}`,
        `http://127.0.0.1:${serverPort}/`,
      ],
      { stdio: 'ignore' },
    );
    chrome.on('error', (error) => {
      chromeError = error;
    });
    const timeout = Date.now() + 15000;
    let port;
    while (!port && Date.now() < timeout) {
      if (chromeError) throw chromeError;
      if (chrome.exitCode !== null)
        throw new Error(`Chromium exited ${chrome.exitCode}.`);
      try {
        port = Number(
          (await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split(
            '\n',
          )[0],
        );
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    if (!port) throw new Error('Chromium did not open its debugging endpoint.');
    let target;
    while (!target && Date.now() < timeout) {
      const pages = await (
        await fetch(`http://127.0.0.1:${port}/json/list`)
      ).json();
      target = pages.find(
        (page) =>
          page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`),
      );
      if (!target) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!target)
      throw new Error('Canvas connection observer fixture did not open.');
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let sequence = 0;
    const call = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => {
          socket.removeEventListener('message', onMessage);
          reject(new Error(`${method} timed out.`));
        }, 15000);
        const onMessage = (message) => {
          const result = JSON.parse(message.data);
          if (result.id !== id) return;
          clearTimeout(timer);
          socket.removeEventListener('message', onMessage);
          if (result.error) reject(new Error(result.error.message));
          else resolve(result.result);
        };
        socket.addEventListener('message', onMessage);
        socket.send(JSON.stringify({ id, method, params }));
      });
    const evaluate = async (expression) => {
      const result = await call('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (result.exceptionDetails)
        throw new Error(
          result.exceptionDetails.exception?.description ??
            result.exceptionDetails.text,
        );
      return result.result.value;
    };
    await call('Emulation.setDeviceMetricsOverride', {
      width: 1000,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    let ready = false;
    while (!ready && Date.now() < timeout) {
      try {
        ready = await evaluate(
          "Boolean(window.geometryFixture && document.querySelector('[data-node-id=a]'))",
        );
      } catch {
        /* Page is loading. */
      }
      if (!ready) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(
      ready,
      'Canvas connection observer fixture did not finish loading.',
    );
    const read = (expression) =>
      evaluate(`window.geometryFixture.${expression}`);
    const center = (selector) =>
      evaluate(
        `(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`,
      );
    const mouse = (type, p, buttons = 0) =>
      call('Input.dispatchMouseEvent', {
        type,
        ...p,
        button: 'left',
        buttons,
        clickCount: 1,
      });
    const pause = () => new Promise((resolve) => setTimeout(resolve, 100));
    const commitStart = await center(
      '#canvas-a [data-node-id="a"] [data-handle-kind="source"]',
    );
    const commitEnd = await center(
      '#canvas-a [data-node-id="b"] [data-handle-kind="target"]',
    );
    assert.equal(
      await evaluate(
        `document.querySelector('#canvas-a [data-node-id="a"]').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}))`,
      ),
      true,
      'idle drag remains available',
    );
    await mouse('mouseMoved', commitStart);
    await mouse('mousePressed', commitStart, 1);
    assert.equal(
      await evaluate(
        `document.querySelector('#canvas-a [data-node-id="a"]').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}))`,
      ),
      false,
      'active connection suppresses native drag',
    );
    await mouse('mouseMoved', commitEnd, 1);
    assert.equal((await read('a.geometry.get()')).isValid, true);
    await mouse('mouseReleased', commitEnd);
    assert.equal((await read('a.canvas.getSnapshot()')).edges.length, 1);
    assert.ok((await read('a.events')).some((e) => e.outcome === 'committed'));
    await read('resetA()');
    const start = await center(
      '#canvas-a [data-node-id="a"] [data-handle-kind="source"]',
    );
    await mouse('mouseMoved', start);
    await mouse('mousePressed', start, 1);
    const point = { x: start.x + 20, y: start.y + 100 };
    await mouse('mouseMoved', point, 1);
    let state = await read('a.geometry.get()');
    assert.equal(state.inProgress, true);
    assert.equal(state.fromNode.userNode.id, 'a');
    assert.equal((await read('b.geometry.get()')).inProgress, false);
    const pane = await evaluate(
      `(()=>{let r=document.querySelector('#canvas-a .graphkit-canvas').getBoundingClientRect();return {x:${point.x}-r.left,y:${point.y}-r.top}})()`,
    );
    assert.deepEqual(state.pointer, pane);
    assert.deepEqual(state.to, pane);
    const initialViewport = await read('a.canvas.getViewport()');
    assert.ok(
      Math.abs(
        state.toFlow.x - (pane.x - initialViewport.x) / initialViewport.zoom,
      ) < 0.1,
    );
    await read('a.canvas.setViewport({x:20,y:10,zoom:2})');
    state = await read('a.geometry.get()');
    assert.deepEqual(state.pointer, pane);
    assert.deepEqual(state.to, pane);
    const viewport = await read('a.canvas.getViewport()');
    assert.ok(
      Math.abs(state.toFlow.x - (pane.x - viewport.x) / viewport.zoom) < 0.1,
    );
    const before = state.from;
    await read(
      `a.canvas.graphState.updateNode('a',{handles:[{id:'out',kind:'source',side:'right',position:{x:80,y:25}}]})`,
    );
    await pause();
    state = await read('a.geometry.get()');
    assert.notDeepEqual(
      state.from,
      before,
      'handle update must notify geometry',
    );
    const oldNodeWidth = state.fromNode.measured.width;
    await evaluate(
      `document.head.append(Object.assign(document.createElement('style'),{textContent:'#canvas-a [data-node-id="a"]{width:310px!important}'}))`,
    );
    await pause();
    state = await read('a.geometry.get()');
    assert.notEqual(oldNodeWidth, 310);
    assert.equal(
      state.fromNode.measured.width,
      310,
      'node resize must be remeasured',
    );
    const oldWidth = state.fromHandle.width;
    await evaluate(
      `document.querySelector('#canvas-a [data-node-id="a"] [data-handle-kind="source"]').style.width='24px'`,
    );
    await pause();
    state = await read('a.geometry.get()');
    assert.notEqual(
      state.fromHandle.width,
      oldWidth,
      'handle resize must be remeasured',
    );
    await read('a.setValid(false)');
    const end = await center(
      '#canvas-a [data-node-id="b"] [data-handle-kind="target"]',
    );
    await mouse('mouseMoved', { x: end.x + 2, y: end.y + 2 }, 1);
    state = await read('a.geometry.get()');
    assert.equal(state.isValid, false);
    assert.equal(state.toNode.userNode.id, 'b');
    assert.deepEqual(state.to, state.pointer);
    assert.notDeepEqual(state.toFlow, {
      x: state.toHandle.x + state.toHandle.width / 2,
      y: state.toHandle.y + state.toHandle.height / 2,
    });
    await mouse('mouseReleased', end);
    assert.equal((await read('a.geometry.get()')).inProgress, false);
    assert.ok((await read('a.events')).some((e) => e.outcome === 'invalid'));
    await read('a.setValid(true)');
    await read('a.canvas.setViewport({x:0,y:0,zoom:1})');
    const retryStart = await center(
      '#canvas-a [data-node-id="a"] [data-handle-kind="source"]',
    );
    const retryEnd = await center(
      '#canvas-a [data-node-id="b"] [data-handle-kind="target"]',
    );
    await mouse('mouseMoved', retryStart);
    await mouse('mousePressed', retryStart, 1);
    await mouse('mouseMoved', retryEnd, 1);
    assert.equal(
      (await read('a.geometry.get()')).isValid,
      true,
      'retry after invalid must remain active over target',
    );
    await mouse('mouseReleased', retryEnd);
    assert.equal(
      (await read('a.canvas.getSnapshot()')).edges.length,
      1,
      'retry must commit',
    );
    assert.ok((await read('a.events')).some((e) => e.outcome === 'committed'));
    await read('b.canvas.setViewport({x:15,y:10,zoom:1.2})');
    const startB = await center(
      '#canvas-b [data-node-id="a"] [data-handle-kind="source"]',
    );
    const endB = await center(
      '#canvas-b [data-node-id="b"] [data-handle-kind="target"]',
    );
    await mouse('mouseMoved', startB);
    await mouse('mousePressed', startB, 1);
    await mouse('mouseMoved', endB, 1);
    state = await read('b.geometry.get()');
    assert.equal(state.isValid, true);
    assert.deepEqual(state.toFlow, {
      x: state.toHandle.x + state.toHandle.width / 2,
      y: state.toHandle.y + state.toHandle.height / 2,
    });
    const vb = await read('b.canvas.getViewport()');
    assert.deepEqual(state.to, {
      x: state.toFlow.x * vb.zoom + vb.x,
      y: state.toFlow.y * vb.zoom + vb.y,
    });
    await mouse('mouseReleased', endB);
    assert.ok((await read('b.events')).some((e) => e.outcome === 'proposed'));
    assert.equal((await read('b.canvas.getSnapshot()')).edges.length, 0);
    await read('a.dispose()');
    assert.equal(
      await evaluate(
        `(()=>{try{window.geometryFixture.a.geometry.refresh();return false}catch{return true}})()`,
      ),
      true,
    );
    assert.equal((await read('b.geometry.get()')).inProgress, false);
    await read('b.dispose()');
    console.log(
      'Chromium connection geometry passed: pointer, viewport, handle update, invalid target, controlled proposal and isolated cleanup.',
    );
  }
} finally {
  socket?.close();
  if (chrome) {
    chrome.kill('SIGTERM');
    await new Promise((resolve) => {
      if (
        chrome.exitCode !== null ||
        chrome.signalCode !== null ||
        chromeError
      ) {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, 10000);
      chrome.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  if (server) await new Promise((resolve) => server.close(resolve));
  await rm(userDataDir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}
