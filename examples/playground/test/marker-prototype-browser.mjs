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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-marker-prototype-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/marker-prototype-fixture.ts')], outfile: join(root, 'test/marker-prototype-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><head><link rel="stylesheet" href="/dist/marker-prototype-fixture.css"></head><body style="margin:0;background:white"><main id="canvas" style="position:relative;width:200px;height:200px"></main><script type="module" src="/dist/marker-prototype-fixture.js"></script></body></html>');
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
  while (!ready && Date.now() < timeout) { try { ready = await evaluate("Boolean(window.markerPrototype)"); } catch {} if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(ready, 'Group fixture did not load.');
  await call('Emulation.setDeviceMetricsOverride', { width: 600, height: 400, deviceScaleFactor: 1, mobile: false });
  const svgRed = await evaluate('window.markerSvg()'); assert.ok(svgRed > 0); console.log('minimal SVG marker red pixels',svgRed);
  const live = (await call('Page.captureScreenshot',{format:'png'})).data;
  const baseline=await evaluate(`window.markerReduction(${JSON.stringify(live)},true)`); console.log('reduction',JSON.stringify(baseline)); assert.equal(baseline.base.diff,0);
  for (const mode of ['explicit','equal','square','circle','decimal','decimal-leading-zero','lower-roman','upper-roman','lower-alpha','upper-alpha','nested','ordered','external','vertical','flow-root']) { const info=await evaluate(`window.markerConfigure(${JSON.stringify(mode)})`);const source=(await call('Page.captureScreenshot',{format:'png'})).data;const result=await evaluate(`window.markerReduction(${JSON.stringify(source)})`);console.log(mode,JSON.stringify(info),JSON.stringify(result.base)); assert.equal(result.base.diff,0,`${mode} marker/text pixels`); } await evaluate(`window.markerConfigure('normal')`);
  console.log('outside ranges',JSON.stringify(await evaluate('window.markerRanges()'))); await evaluate(`window.markerConfigure('normal')`);
  const custom=await evaluate('window.markerCustomStyle()'); assert.match(custom,/^Cannot preserve list marker counter style\.$/);
  const filtered=await evaluate('window.markerFiltered()'); assert.match(filtered,/numbering.*filtering/i);
  const stroke=await evaluate('window.markerStroke()'); if(stroke.width > 0) assert.match(stroke.error,/stroke.*marker/i); else assert.equal(stroke.error,'');
  const unsupported=await evaluate('window.markerUnsupported()'); assert.match(unsupported,/unresolved list marker content/i);
  const geometry=await evaluate('window.markerPrototype()'); console.log('marker geometry',JSON.stringify(geometry)); const generated = (await call('Page.captureScreenshot',{format:'png'})).data;
  const diff = await evaluate(`(async()=>{const load=async src=>{const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);return x.getImageData(0,0,c.width,c.height).data};const a=await load(${JSON.stringify(live)}),b=await load(${JSON.stringify(generated)});let pixels=0,redA=0,redB=0;const boxA=[Infinity,Infinity,-1,-1],boxB=[Infinity,Infinity,-1,-1];for(let i=0;i<a.length;i+=4){if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])pixels++;if(a[i]>180&&a[i+1]<80&&a[i+2]<80){redA++;let x=(i/4)%600,y=Math.floor(i/4/600);boxA[0]=Math.min(boxA[0],x);boxA[1]=Math.min(boxA[1],y);boxA[2]=Math.max(boxA[2],x);boxA[3]=Math.max(boxA[3],y);}if(b[i]>180&&b[i+1]<80&&b[i+2]<80){redB++;let x=(i/4)%600,y=Math.floor(i/4/600);boxB[0]=Math.min(boxB[0],x);boxB[1]=Math.min(boxB[1],y);boxB[2]=Math.max(boxB[2],x);boxB[3]=Math.max(boxB[3],y);}}return{pixels,redA,redB,boxA,boxB}})()`);
  console.log('Marker prototype pixel differences:',JSON.stringify(diff)); assert.notEqual(diff.pixels, 0, 'this text proxy does not match the native marker');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
