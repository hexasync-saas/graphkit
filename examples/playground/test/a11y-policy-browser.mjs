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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-a11y-policy-'));
let server;
let chrome;
let socket;
let chromeError;
try {
  const bundle = await build({
    entryPoints: [join(root, 'test/a11y-policy-browser-fixture.ts')],
    outfile: join(root, 'test/a11y-policy-browser-fixture.js'),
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
    '<!doctype html><html><head><link rel="stylesheet" href="/dist/a11y-policy-browser-fixture.css"></head><body><main id="canvas-a" style="width:800px;height:350px"></main><main id="canvas-b" style="width:800px;height:350px"></main><div style="height:1200px"></div><script type="module" src="/dist/a11y-policy-browser-fixture.js"></script></body></html>',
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
          "Boolean(window.a11yFixture && document.querySelector('[data-node-id=a]'))",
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
    const read = expression => evaluate(`window.a11yFixture.${expression}`);
    const key = (key, code, keyCode) => call('Input.dispatchKeyEvent', {type:'keyDown',key,code,windowsVirtualKeyCode:keyCode});
    assert.equal(await evaluate(`document.querySelector('[data-node-id="a"]').tabIndex`),-1);
    assert.equal(await evaluate(`document.querySelector('[data-node-id="b"]').tabIndex`),0);
    assert.equal(await evaluate(`document.querySelector('[data-node-id="c"]').tabIndex`),-1);
    assert.equal(await evaluate(`document.querySelector('[data-edge-hit="ab"]').getAttribute('tabindex')`),'-1');
    assert.equal(await evaluate(`document.querySelector('[data-edge-hit="bc"]').getAttribute('tabindex')`),'0');
    await read(`canvas.setAccessibility({showInteractiveControl:true,ariaLabelConfig:{'controls.interactive.ariaLabel':'Tương tác','node.a11yDescription.ariaLiveMessage':({direction,x,y}) => direction+':'+x+','+y}})`);
    await evaluate(`document.querySelector('[data-node-id="b"]').focus()`);
    await key('ArrowRight','ArrowRight',39);
    assert.equal((await read('canvas.getSnapshot()')).nodes[1].position.x,335);
    assert.equal(await evaluate(`document.querySelector('[aria-live="assertive"]').textContent`),'right:335,40');
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40,modifiers:8});
    assert.equal(await evaluate(`document.querySelector('[aria-live="assertive"]').textContent`),'down:335,60');
    await evaluate(`document.querySelector('[aria-label="Tương tác"]').focus()`);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    assert.equal((await read('canvas.interaction.get()')).nodesDraggable,false);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    assert.equal((await read('canvas.interaction.get()')).nodesDraggable,true);
    await evaluate(`document.querySelector('[data-node-id="b"]').focus()`);
    await read(`canvas.setAccessibility({disableKeyboardA11y:true})`);
    assert.equal(await evaluate(`document.querySelector('[aria-live="assertive"]')`),null);
    await key('ArrowRight','ArrowRight',39);
    assert.equal((await read('canvas.getSnapshot()')).nodes[1].position.x,335);
    await evaluate(`document.querySelector('[aria-label="Custom input"]').focus()`);
    await call('Input.dispatchKeyEvent', {type:'keyDown',key:'x',code:'KeyX',windowsVirtualKeyCode:88,text:'x'});
    assert.equal(await evaluate(`document.querySelector('[aria-label="Custom input"]').value`),'x');
    await evaluate(`document.querySelector('[data-node-id="b"]').focus()`);
    await read(`canvas.graphState.updateNode('b',{focusable:false})`);
    assert.equal(await evaluate(`document.activeElement.classList.contains('graphkit-canvas')`),true);
    await read('canvas.destroy()');
    console.log('Chromium accessibility policy passed: overrides, keyboard mode, editable input and focus fallback.');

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
