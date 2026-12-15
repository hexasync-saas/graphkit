import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable && !process.argv.includes('--serve')) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-connection-events-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/nested-editor-interactions-fixture.ts')], outfile: join(root, 'test/nested-editor-interactions-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/nested-editor-interactions-fixture.css"></head><body><main id="canvas" style="width:800px;height:400px"></main><button id="outside">Outside</button><script type="module" src="/dist/nested-editor-interactions-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Connection events demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Connection events fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  let ready = false;
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.nestedEditor)"); } catch { /* Page is loading. */ } if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Connection events fixture did not finish loading.');
  const read = expression => evaluate(`window.nestedEditor.${expression}`);
  // CDP mouse input initiates an actual browser drag; retain native event propagation.
  const destination = await read('point()'); const source = {x:25,y:25};
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...source});
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...source,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=12;i++) await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:source.x+(destination.x-source.x)*i/12,y:source.y+(destination.y-source.y)*i/12,button:'left',buttons:1});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',...destination,button:'left',buttons:0,clickCount:1});
  assert.deepEqual(await read('drops'),['inner']);
  for (const type of ['dragstart','dragover','drop']) assert.ok((await read('trusted')).includes(type), `${type} must be trusted`);
  assert.deepEqual(await read('errors'),[]); await read('reset()');
  assert.equal(await read("drag('dragover')"),true);assert.equal(await read("drag('drop')"),true);
  assert.deepEqual(await read('drops'),['inner']);assert.deepEqual((await read('events')).filter(e=>e==='dragover'||e==='drop'),['dragover','drop']);
  await read('reset()');assert.equal(await read("drag('drop','invalid json')"),true);
  assert.deepEqual(await read('drops'),[]);assert.equal((await read('errors')).length,1);assert.deepEqual(await read('events'),['drop']);
  await read('reset()');await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const point=await read('point()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1}]});
  await evaluate('new Promise(resolve => setTimeout(resolve,700))');
  assert.deepEqual(await read('opens'),['inner']);assert.ok((await read('events')).includes('pointerdown'));
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await read('reset()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:2}]});
  await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:point.x+20,y:point.y,id:2}]});
  await evaluate('new Promise(resolve => setTimeout(resolve,700))');
  assert.deepEqual(await read('opens'),[]);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.deepEqual(await read('errors'),[]);await read('destroy()');
  console.log('Chromium nested closed-shadow editor interactions passed: drop ownership, propagation, touch hold and cancellation.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
