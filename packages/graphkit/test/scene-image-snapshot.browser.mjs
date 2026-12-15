import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const mode = process.env.IMAGE_SNAPSHOT_CASE ?? 'gif';
const dpr = process.env.IMAGE_SNAPSHOT_DPR === '2' ? 2 : 1;
const gradientTest = false;
const crossfadeTest = process.env.CROSSFADE_CONTENT === '1';
const divTest = gradientTest || crossfadeTest || process.env.DIV_CONTENT === '1';
const inlineBlocked = process.env.BLOCK_INLINE_IMAGE === '1';
const blocked = process.env.BLOCK_CONTENT_IMAGE === '1' || inlineBlocked;
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-pseudo-image-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/scene-image-snapshot.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html data-mode="${mode}" ${inlineBlocked ? 'data-inline-test' : ''} ${divTest ? 'data-div-test' : ''} ${gradientTest ? 'data-gradient-test' : ''} ${crossfadeTest ? 'data-crossfade-test' : ''}><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const gif = Buffer.from('R0lGODlhAQABAIAAAP8AAAAA/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQAZAAAACwAAAAAAQABAAACAkQBACH5BAD0AQAALAAAAAABAAEAAAICTAEAOw==','base64');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==', 'base64');
  const red=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFklEQVR4nGP4z8DwnxTMMKphVAN2DACK0x7wacHtFwAAAABJRU5ErkJggg==', 'base64'),blue=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAAFUlEQVR4nGNgYPj/nzQ8qmFUA1YMAGvkHvAljy3hAAAAAElFTkSuQmCC', 'base64');
  server = createServer((req, res) => { if (req.url === '/animated.gif') { res.writeHead(200, {'content-type':'image/gif'});res.end(gif); } else if (req.url === '/density.png') {res.writeHead(200, {'content-type':'image/png'});res.end(red);} else if (req.url === '/logo.png' || req.url === '/replacement.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(req.url === '/replacement.png' ? blue : red); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': `default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src ${inlineBlocked ? "'self' blob:" : blocked ? 'data: blob:' : "'self' data: blob:"}; connect-src 'self'` }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', ...(dpr === 2 ? ['--force-device-scale-factor=2'] : []), '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait('Boolean(window.ready)');
  if (mode === 'gif') {
    const end = Date.now() + 12000; let blue = false;
    while (Date.now() < end && !blue) {
      const shot = await call('Page.captureScreenshot', { format: 'png' });
      blue = (await call('Runtime.evaluate', { awaitPromise:true, returnByValue:true, expression:`(async()=>{const i=new Image();i.src='data:image/png;base64,${shot.data}';await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return [10,50].every(v=>{const p=x.getImageData(v*${dpr},10*${dpr},1,1).data;return p[2]>200&&p[0]<20})})()` })).result.value;
      if (!blue) await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.ok(blue, 'GIFs did not reach the blue frame.');
  }
  if (mode === 'density-resize') {
    await call('Runtime.evaluate', { expression: 'window.runSnapshot(); true', returnByValue: true });
    await wait('typeof window.releaseSnapshot === \"function\"');
    await call('Emulation.setDeviceMetricsOverride', { width: 400, height: 100, deviceScaleFactor: dpr, mobile: false });
    await evaluate('window.releaseSnapshot()');
    await wait("Boolean(document.querySelector('#result')?.textContent)");
  } else await call('Runtime.evaluate', { expression: 'window.runSnapshot()', awaitPromise: true });
  const output = await evaluate("document.querySelector('#result').textContent"); assert.ok(!output.startsWith('error'), output); const value=JSON.parse(output);
  if (['abort','ratio','source-change'].includes(mode)) { assert.equal(value.rejected,true); assert.equal(value.clean,true); }
  else if (mode === 'fallback') { assert.equal(value.fetches,1); assert.equal(value.embedded,true); }
  else {
    if (mode === 'css') assert.deepEqual(value.calls, []);
    else if ((mode === 'density' || mode === 'density-resize')) { assert.deepEqual(value.calls,['first:url']); assert.equal(value.density,true); }
    else assert.deepEqual(value.calls, mode === 'same' ? ['first:url','second:url'] : ['first:url','second:data']);
    const shot=await call('Page.captureScreenshot',{format:'png'});const result=await call('Runtime.evaluate',{expression:`(async()=>{const i=new Image();i.src='data:image/png;base64,${shot.data}';await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);if('${mode}'==='same'){return [10,50].map(v=>[...x.getImageData((300+v)*${dpr},10*${dpr},1,1).data])}const a=x.getImageData(0,0,80*${dpr},60*${dpr}).data,b=x.getImageData(300*${dpr},0,80*${dpr},60*${dpr}).data;let diff=0;for(let j=0;j<a.length;j+=4)if(a[j]!==b[j]||a[j+1]!==b[j+1]||a[j+2]!==b[j+2]||a[j+3]!==b[j+3])diff++;return diff})()`,returnByValue:true,awaitPromise:true});
    if(mode==='same') assert.deepEqual(result.result.value,[[255,0,0,255],[0,0,255,255]]); else assert.equal(result.result.value,0);
  }
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
