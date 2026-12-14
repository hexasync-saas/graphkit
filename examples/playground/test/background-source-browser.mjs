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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-background-source-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/background-source-browser-fixture.ts')], outfile: join(root, 'test/background-source-browser-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/background-source-browser-fixture.css"></head><body style="margin:0;background:white"><main id="canvas" style="position:relative;width:200px;height:200px"></main><script type="module" src="/dist/background-source-browser-fixture.js"></script></body></html>');
  server = createServer((request, response) => { const path = request.url === '/help-parity.html' ? '/' : request.url; const content = files.get(path); if (!content) { response.writeHead(404); response.end(); return; } response.writeHead(200, { 'content-type': path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.css') ? 'text/css' : 'text/javascript' }); response.end(content); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const serverPort = server.address().port;
  if (process.argv.includes('--serve')) {
    console.log(`Help parity demo: http://127.0.0.1:${serverPort}/`);
    await new Promise(resolve => { process.once('SIGINT', resolve); process.once('SIGTERM', resolve); });
  } else {
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, `http://127.0.0.1:${serverPort}/`], { stdio: 'ignore' });
  chrome.on('error', error => { chromeError = error; });
  const timeout = Date.now() + 15000; let port;
  while (!port && Date.now() < timeout) { if (chromeError) throw chromeError; if (chrome.exitCode !== null) throw new Error(`Chromium exited ${chrome.exitCode}.`); try { port = Number((await readFile(join(userDataDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!port) throw new Error('Chromium did not open its debugging endpoint.');
  let target;
  while (!target && Date.now() < timeout) { const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = pages.find(page => page.type === 'page' && page.url.includes(`127.0.0.1:${serverPort}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw new Error('Group fixture did not open.');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.backgroundSource)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Group fixture did not load.');
  await call('Emulation.setDeviceMetricsOverride', { width: 600, height: 600, deviceScaleFactor: 1, mobile: false });
  const png = (await call('Page.captureScreenshot', { format: 'png' })).data;
  const pixels = await evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${png}'; await image.decode(); const canvas = document.createElement('canvas'); canvas.width=image.width; canvas.height=image.height; const ctx=canvas.getContext('2d'); ctx.drawImage(image,0,0); const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data); return { dot:pixel(43,85), nextX:pixel(103,85), nextY:pixel(43,185), between:pixel(70,120) }; })()`);
  for (const key of ['dot','nextX','nextY']) { assert.ok(pixels[key][0] > 200 && pixels[key][1] < 60 && pixels[key][2] < 60, `${key} is red: ${pixels[key]}`); }
  assert.ok(pixels.between[0] > 240 && pixels.between[1] > 240 && pixels.between[2] > 240, `between is white: ${pixels.between}`);
  const current = await evaluate(`window.backgroundSource.element.querySelector('pattern').getAttribute('patternTransform')`); assert.equal(current, 'translate(-45 23) scale(2) translate(-19 -22)');
  await evaluate(`window.backgroundSource.setOptions({pattern:'lines',spacing:[30,50],size:6,offset:{x:4,y:-3},anchor:'vue-flow',color:'red',lineWidth:2})`);
  const nextPng = (await call('Page.captureScreenshot', { format: 'png' })).data;
  const linePixels = await evaluate(`(async () => { const image = new Image(); image.src = 'data:image/png;base64,${nextPng}'; await image.decode(); const canvas = document.createElement('canvas'); canvas.width=image.width; canvas.height=image.height; const ctx=canvas.getContext('2d'); ctx.drawImage(image,0,0); return [[7,60],[40,29],[40,60]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data)); })()`);
  for (const pixel of linePixels.slice(0,2)) assert.ok(pixel[0] > 200 && pixel[1] < 60 && pixel[2] < 60, `grid line is red: ${pixel}`);
  assert.ok(linePixels[2][0] > 240 && linePixels[2][1] > 240 && linePixels[2][2] > 240, `grid interior is white: ${linePixels[2]}`);
  await evaluate(`window.backgroundSource.setOptions({pattern:'cross',spacing:[0,20],size:0,anchor:'vue-flow',color:'red',x:13,y:9}); window.backgroundSource.update({x:0,y:0,zoom:2})`);
  const sourceDefaults = await evaluate(`(() => { const p=window.backgroundSource.element.querySelector('pattern'); const r=window.backgroundSource.element.querySelector('rect'); return { width:p.getAttribute('width'),height:p.getAttribute('height'),path:p.querySelector('path').getAttribute('d'),x:r.getAttribute('x'),y:r.getAttribute('y') }; })()`);
  assert.deepEqual(sourceDefaults, { width:'0.5',height:'20',path:'M 3 0 V 6 M 0 3 H 6',x:'13',y:'9' });
  await evaluate(`window.backgroundSource.setOptions({pattern:'dots',id:'đơn /#',patternClassName:'host-pattern',bgColor:'rgb(18, 52, 86)',color:'red'}); window.secondBackground=window.createWorkflowCanvasBackground(document,{pattern:'dots',id:'đơn /#'}); document.body.append(window.secondBackground.element)`);
  const custom = await evaluate(`(() => { const a=window.backgroundSource.element, b=window.secondBackground.element; return { id:a.querySelector('pattern').id, other:b.querySelector('pattern').id, fill:a.querySelector('rect').getAttribute('fill'), klass:a.querySelector('circle').getAttribute('class'), color:a.style.backgroundColor }; })()`);
  assert.notEqual(custom.id,custom.other); assert.match(custom.id,/^[a-zA-Z0-9_-]+$/); assert.equal(custom.fill,`url(#${custom.id})`); assert.equal(custom.klass,'host-pattern'); assert.equal(custom.color,'rgb(18, 52, 86)');
  await evaluate(`window.slotDisposals=0; window.slotUpdates=0; window.backgroundSource.setRenderers({pattern:(container,context)=>{const circle=document.createElementNS('http://www.w3.org/2000/svg','circle'); circle.setAttribute('cx','5'); circle.setAttribute('cy','5'); circle.setAttribute('r','3'); circle.setAttribute('fill','red'); container.append(circle); return {update(next){window.slotUpdates++; circle.dataset.patternId=next.patternId},dispose(){window.slotDisposals++}}},overlay:(container)=>{const rect=document.createElementNS('http://www.w3.org/2000/svg','rect');rect.setAttribute('x','120');rect.setAttribute('y','120');rect.setAttribute('width','10');rect.setAttribute('height','10');rect.setAttribute('fill','lime');container.append(rect);return {update(){window.slotUpdates++},dispose(){window.slotDisposals++}}}}); window.backgroundSource.update({x:0,y:0,zoom:1});`);
  const slotPng = (await call('Page.captureScreenshot', { format:'png' })).data;
  const slotPixels = await evaluate(`(async () => {const image=new Image();image.src='data:image/png;base64,${slotPng}';await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);return [[5,5],[125,125]].map(([a,b])=>Array.from(x.getImageData(a,b,1,1).data))})()`);
  assert.ok(slotPixels[0][0]>200 && slotPixels[0][1]<60, `custom dot: ${slotPixels[0]}`); assert.ok(slotPixels[1][1]>200 && slotPixels[1][0]<60, `custom overlay: ${slotPixels[1]}`);
  assert.ok(await evaluate('window.slotUpdates >= 2')); await evaluate('window.backgroundSource.setRenderers({})'); assert.equal(await evaluate('window.slotDisposals'),2);
  await evaluate('window.secondBackground.destroy()');
  await evaluate('window.backgroundSource.destroy()'); console.log('Chromium background: anisotropic spacing, source anchoring and negative pan pixels passed.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
