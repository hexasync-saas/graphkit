import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const gradientTest = process.env.GRADIENT_CONTENT === '1';
const crossfadeTest = process.env.CROSSFADE_CONTENT === '1';
const divTest = gradientTest || crossfadeTest || process.env.DIV_CONTENT === '1';
const inlineBlocked = process.env.BLOCK_INLINE_IMAGE === '1';
const blocked = process.env.BLOCK_CONTENT_IMAGE === '1' || inlineBlocked;
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-pseudo-image-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/scene-content-image.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html ${inlineBlocked ? 'data-inline-test' : ''} ${divTest ? 'data-div-test' : ''} ${gradientTest ? 'data-gradient-test' : ''} ${crossfadeTest ? 'data-crossfade-test' : ''}><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==', 'base64');
  const red=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==', 'base64'),blue=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFUlEQVR4nGNgYPj/nzQ8qmFUA1YMAGvkHvAljy3hAAAAAElFTkSuQmCC', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png' || req.url === '/replacement.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(req.url === '/replacement.png' ? blue : red); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': `default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src ${inlineBlocked ? "'self' blob:" : blocked ? 'data: blob:' : "'self' data: blob:"}; connect-src 'self'` }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (blocked) { assert.match(output, /Cannot verify a CSS content image/); } else {
  assert.ok(!output.startsWith('error'), output); assert.deepEqual(JSON.parse(output).map(item => item.external), [false, false, false, false, false]); assert.equal(JSON.parse(output)[0].important, true);
  const shot=await call('Page.captureScreenshot',{format:'png'});const result=await call('Runtime.evaluate',{expression:`(async()=>{const i=new Image();i.src='data:image/png;base64,${shot.data}';await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const ctx=c.getContext('2d');ctx.drawImage(i,0,0);const counts=[];for(let row=0;row<5;row++){const a=ctx.getImageData(0,row*100,250,80).data,b=ctx.getImageData(300,row*100,250,80).data;let d=0;for(let j=0;j<a.length;j+=4)if(Math.max(...[0,1,2,3].map(k=>Math.abs(a[j+k]-b[j+k])))>${gradientTest ? 1 : 0})d++;counts.push(d)}return counts})()`,returnByValue:true,awaitPromise:true}); assert.deepEqual(result.result.value, [0, 0, 0, 0, 0]);
  }
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
