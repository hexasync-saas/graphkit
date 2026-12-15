import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-drop-hit-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/node-drop-hit.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  for (const [mode, root, offset] of [['default','light',9],['zero','light',0],['wide','light',9],['stack','light',0],['retarget','light',0],['replace','light',0],['width-up','light',12],['width-off','light',0],['stack-update','light',12],['css','light',54],['dash-gap','light',0],['dash-offset','light',0],['wide','open',9],['wide','closed',9]]) {
    await evaluate(`window.fixture.init(${JSON.stringify(mode)},${JSON.stringify(root)})`);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    if(mode==='css') await evaluate('window.fixture.css(160)');
    if(mode==='dash-gap') await evaluate('window.fixture.cssDash(0)');
    if(mode==='dash-offset') await evaluate('window.fixture.cssDash(-10)');
    const p=await evaluate('window.fixture.sample()');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.sx,y:p.sy});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.sx,y:p.sy,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.tx,y:p.ty+offset,button:'left',buttons:1});
    if(mode==='retarget') await evaluate('window.fixture.retarget()');
    if(mode==='replace') await evaluate('window.fixture.recreate()');
    if(mode==='width-up') await evaluate('window.fixture.changeWidth(30)');
    if(mode==='width-off') await evaluate('window.fixture.changeWidth(0)');
    if(mode==='stack-update') await evaluate('window.fixture.raise()');
    if(mode==='css') {await evaluate('window.fixture.css(40)'); await evaluate('window.fixture.watch()');}
    await evaluate('window.fixture.shift()');
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.tx,y:p.ty+offset,button:'left',buttons:0,clickCount:1});
    const requests = await evaluate('window.fixture.requests()'); const expected = ['zero','width-off','retarget','replace','dash-gap'].includes(mode) ? [] : [mode === 'stack' ? 'high' : 'low']; assert.deepEqual(requests, expected, `${mode}/${root}`); if(mode==='css') assert.deepEqual(await evaluate('window.fixture.observed()'), []);
  }
  await evaluate('window.fixture.canvas().destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
