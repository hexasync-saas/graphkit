import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const userDataDir = await mkdtemp(join(tmpdir(), 'group-bfcache-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('examples/playground/demo/group-layout.ts')], alias: {'@beehexa/graphkit/theme.css':resolve('packages/graphkit/styles/theme.css'), '@beehexa/graphkit':resolve('packages/graphkit/src/index.ts')}, loader:{'.css':'empty'}, bundle: true, write: false, format: 'iife', logLevel: 'silent', target:'esnext' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const page = await readFile(resolve('examples/playground/demo/group-layout.html'),'utf8');
  const html = page.replace('</head>',`<script>window.addEventListener('error',e=>window.__error=e.message);window.addEventListener('unhandledrejection',e=>window.__error=String(e.reason))</script></head>`).replace('<script type="module" src="/dist/group-layout.js"></script>', `<script src="data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}"></script>`);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Page.enable');
  let restoreFailure=''; socket.addEventListener('message',event=>{const value=JSON.parse(event.data);if(value.method==='Page.backForwardCacheNotUsed')restoreFailure=value.params.notRestoredExplanations.map(item=>`${item.type} ${item.reason}`).join(', ');});
  const deadline2=Date.now()+10000;while(!await evaluate("Boolean(document.querySelector('.graphkit-canvas'))")){if(Date.now()>deadline2)throw Error('canvas not ready '+await evaluate('window.__error'));await new Promise(resolve=>setTimeout(resolve,25));}
  // Leave only after the document has loaded: Chromium drops a cached page whose own response is still arriving (NetworkExceedsBufferLimit).
  const loaded=async path=>{const limit=Date.now()+10000;while(true){try{if(await evaluate(`location.pathname===${JSON.stringify(path)}&&document.readyState==='complete'`))return;}catch{}if(Date.now()>limit)throw Error(`${path} did not finish loading.`);await new Promise(resolve=>setTimeout(resolve,30));}};
  await loaded('/');
  await evaluate("window.__restored=false;window.addEventListener('pageshow',e=>{window.__restored=e.persisted});window.addEventListener('pagehide',e=>sessionStorage.setItem('group_bfcache_hide',String(e.persisted)))");
  await call('Page.navigate',{url:`http://127.0.0.1:${port}/away`});
  await loaded('/away');
  await evaluate('history.back()'); await loaded('/');
  // A reloaded page has no __restored value, so a lost BFCache entry fails here with Chromium's reason.
  assert.equal(await evaluate('window.__restored ?? null'),true,`The page was reloaded instead of restored from BFCache: ${restoreFailure || 'no reason reported'}`);
  assert.deepEqual(await evaluate("({hidden:sessionStorage.getItem('group_bfcache_hide'),canvas:!!document.querySelector('.graphkit-canvas')})"), {hidden:'true',canvas:true});
  const status = await evaluate("(()=>{document.querySelector('[data-group-toggle=retry]').click();return document.querySelector('#status').textContent})()");
  assert.match(status, /Preparing group layout/);
  await evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}))");
  assert.equal(await evaluate("!!document.querySelector('.graphkit-canvas')"), false);
  console.log('Group layout survives BFCache and cleans up on a later non-persisted pagehide.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(userDataDir, { recursive: true, force: true, maxRetries: 3 }); }
