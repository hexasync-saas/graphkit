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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-edge-motion-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/edge-motion-browser-fixture.ts')], outfile: join(root, 'test/edge-motion-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/edge-motion-browser-fixture.css"><style>body{margin:0} #canvas{margin:73px 0 0 91px;width:700px;height:400px}</style></head><body><main id="canvas"></main><script type="module" src="/dist/edge-motion-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/connection-events.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Edge motion demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1200,1000', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Edge motion fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.edgeMotionFixture && document.querySelector('[data-edge-id=one]')?.getAttribute('d'))"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Edge motion fixture did not finish loading.');
  const read = expression => evaluate(`window.edgeMotionFixture.${expression}`);
  const style = selector => evaluate(`(() => { const s=getComputedStyle(document.querySelector(${JSON.stringify(selector)})); return {stroke:s.stroke,animation:s.animationName,state:s.animationPlayState}; })()`);
  let first = await style('[data-edge-id=one]'); let second = await style('[data-edge-id=two]'); const hit = await style('[data-edge-hit=one]');
  assert.equal(first.stroke,'rgb(255, 0, 0)'); assert.equal(first.animation,'wf-edge-dash'); assert.equal(second.stroke,'rgb(0, 0, 255)'); assert.equal(second.animation,'none'); assert.equal(hit.animation,'none');
  await evaluate("document.querySelector('[data-workflow-animation-pause]').click()"); first=await style('[data-edge-id=one]'); assert.equal(first.state,'paused');
  await read('canvas.setEdgeAnimationPaused(false)'); assert.equal((await style('[data-edge-id=one]')).state,'running');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]}); assert.equal((await style('[data-edge-id=one]')).animation,'none');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await evaluate("document.body.classList.add('bh-motion-reduced')"); assert.equal((await style('[data-edge-id=one]')).animation,'none'); await evaluate("document.body.classList.remove('bh-motion-reduced')");
  await evaluate("document.querySelector('[data-edge-hit=one]').focus()"); assert.equal(await evaluate("document.activeElement === document.querySelector('[data-edge-hit=one]')"), true); assert.equal((await style('[data-edge-id=one]')).stroke,'rgb(255, 0, 0)'); assert.notEqual((await style('[data-edge-focus=one]')).stroke,'none');
  await evaluate("document.querySelector('[data-edge-hit=one]').blur()");
  await read("canvas.trace('a',{direction:'out',depth:1})"); assert.notEqual((await style('[data-edge-id=one]')).stroke,'rgb(255, 0, 0)'); await read('canvas.clearTrace()');
  assert.equal(await evaluate(`(() => { try { window.edgeMotionFixture.canvas.graphState.updateEdge('one',{style:{stroke:'red','--host-content':'\"/><script>window.injected=true</script>'}}); return false; } catch { return true; } })()`),true); assert.equal(await evaluate('window.injected ?? false'),false);
  await read("canvas.graphState.updateEdge('one',{selected:true})"); assert.notEqual((await style('[data-edge-id=one]')).stroke,'rgb(255, 0, 0)');
  const png=await read('exportStyle()'); assert.equal(png.type,'image/png'); assert.ok(png.size>0); assert.equal(png.animation,'none'); assert.equal(png.stroke,'red');
  await read("canvas.graphState.setEdges(edges=>edges.map(edge=>{if(edge.id==='one'){const {selected,style,...rest}=edge;return rest;}return {...edge,selected:false};}))");
  await read("canvas.setDefaultEdgeOptions({selected:true,animated:false,style:{opacity:0}})");
  assert.equal(await evaluate("document.querySelector('[data-edge-hit=one]').getAttribute('aria-pressed')"),'true');
  assert.equal(await evaluate("document.querySelector('[data-edge-hit=two]').getAttribute('aria-pressed')"),'false');
  assert.equal((await read('canvas.getSelectedEdges()')).length,0); assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-edge-id=one]')).opacity"),'1');
  assert.equal(await evaluate("document.querySelector('[data-workflow-animation-pause]').hidden"),true);
  await read('canvas.destroy()'); console.log('Chromium edge style/motion passed: overrides, semantic state, pause, reduced motion and static PNG.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
