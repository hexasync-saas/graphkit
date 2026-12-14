import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-shortcuts-radius-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: ['packages/graphkit/test/node-card-intrinsic.browser.fixture.ts'], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens} @font-face {font-family:LateShapeFont;src:url(/font.ttf)} [data-card-field=title] {font-family:LateShapeFont, monospace!important;font-size:20px!important;line-height:25px!important}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const font = await readFile(resolve('packages/graphkit/test/fixtures/fonts/inter-latin-opsz-wght-normal.woff2'));
  let pendingFont; server = createServer((req, res) => { if(req.url === '/font.ttf') { pendingFont = res; return; } res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${process.env.MODE ? `?${process.env.MODE}` : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2 = Date.now()+10000;
  while (!await evaluate('Boolean(window.fixture)')) { if(Date.now()>deadline2) throw Error('not ready'); await new Promise(r=>setTimeout(r,30)); }
  await evaluate('new Promise(r=>setTimeout(r,300))'); const before=await evaluate('window.fixture.read()');
  while (!pendingFont && Date.now() < deadline2) await new Promise(r=>setTimeout(r,30)); assert.ok(pendingFont, 'font request started'); pendingFont.writeHead(200, { 'content-type': 'font/woff2' }); pendingFont.end(font);
  await evaluate('document.fonts.ready'); await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const after=await evaluate('window.fixture.read()');
  const check = async selector => {
    const result = await evaluate(`Array.from(document.querySelectorAll('[data-node-id]')).flatMap(n => {
      const path = n.querySelector('[data-node-shape]');
      const matrix = path.getScreenCTM().inverse();
      return Array.from(n.querySelectorAll(${JSON.stringify(selector)})).map(el => {
        const r = el.getBoundingClientRect();
        return { id: n.dataset.nodeId, field: el.dataset.cardField,
          inside: [[r.left,r.top],[r.right,r.top],[r.left,r.bottom],[r.right,r.bottom]].every(([x,y]) => path.isPointInFill(new DOMPoint(x,y).matrixTransform(matrix))) };
      });
    })`);
    for (const item of result) assert.equal(item.inside, true, `${item.id} ${item.field} must remain inside its outline`);
  };
  await check('[data-card-rows] [data-card-field]');
  await evaluate('window.fixture.zoom(.5)'); await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  await check('[data-card-overview] [data-card-field]');
  await evaluate('window.fixture.switchPadding()');
  await evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  await check('[data-card-overview] [data-card-field]');
  await evaluate('window.fixture.zoom(1)');
  await check('[data-card-rows] [data-card-field]');
  const switched = await evaluate('window.fixture.switchShape()');
  assert.equal(switched.display, ''); assert.equal(switched.columns, '');
  assert.equal(switched.overviewDisplay, 'flex'); assert.equal(switched.overviewGap, 'var(--bh-space-100)');
  await evaluate('window.fixture.destroy()'); console.log('Intrinsic node card content fits after a font change.');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
