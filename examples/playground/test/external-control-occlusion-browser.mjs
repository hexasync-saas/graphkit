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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-external-occlusion-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/external-control-occlusion-fixture.ts')], outfile: join(root, 'test/external-control-occlusion-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><body><div id="scene" style="position:relative;width:600px;height:400px;transform:translate(30px,20px) scale(2);transform-origin:0 0"><script type="module" src="/dist/external-control-occlusion-fixture.js"></script></div></body></html>');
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
  if (!target) throw new Error('Help fixture did not open.');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let sequence = 0;
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { socket.removeEventListener('message', onMessage); reject(new Error(`${method} timed out.`)); }, 15000);
    const onMessage = message => { const result = JSON.parse(message.data); if (result.id !== id) return; clearTimeout(timer); socket.removeEventListener('message', onMessage); if (result.error) reject(new Error(result.error.message)); else resolve(result.result); };
    socket.addEventListener('message', onMessage); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
  let ready=false; while(!ready&&Date.now()<timeout){try{ready=await evaluate('Boolean(window.externalOcclusion)')}catch{} if(!ready)await new Promise(resolve=>setTimeout(resolve,50));} assert.ok(ready);
  const point=async(x,y)=>evaluate(`(() => { const r=document.querySelector('#scene').getBoundingClientRect();const scale=r.width/document.querySelector('#scene').offsetWidth;return {x:r.left+${x}*scale,y:r.top+${y}*scale}; })()`);
  const down=async p=>{await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});};
  const up=async p=>call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});
  for(const [x,y] of [[5,5],[20,30],[50,30],[50,10]]) {const p=await point(x,y);await down(p);await up(p);}
  assert.deepEqual(await evaluate('window.externalOcclusion.calls'),['control','edge','host','control'],'Native edge stroke and host button block only their true hit regions.');
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  {const p=await point(20,30);await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  assert.equal((await evaluate('window.externalOcclusion.calls')).at(-1),'edge','Touch must reach the native edge hit path.');

  for(const [x,y] of [[200,10],[200,50]]) {const q=await point(x,y);await down(q);await up(q);}
  assert.deepEqual((await evaluate('window.externalOcclusion.calls')).slice(-2),['control2','curve'],'Host-supplied filled quadratic path exactly matches native hit area.');
  await evaluate(`window.externalOcclusion.manager.setExternalOccluders([{...window.externalOcclusion.edgeHit,zIndex:0},window.externalOcclusion.hostHit,window.externalOcclusion.exactCurve])`);
  {const p=await point(20,30);await down(p);await up(p);} assert.equal((await evaluate('window.externalOcclusion.calls')).at(-1),'control','Equal edge z remains behind owner control.');
  const p=await point(5,5);await down(p);assert.equal(await evaluate('window.externalOcclusion.group.hasPointerCapture(1)'),true);
  await evaluate(`window.externalOcclusion.manager.setExternalOccluders([{id:'curved-stroke',kind:'edge',zIndex:9,unresolvedReason:'Native curved stroke outline is unavailable'}])`);
  assert.equal(await evaluate('window.externalOcclusion.manager.getUnresolvedOccluders()[0].id'), 'curved-stroke');
  assert.equal(await evaluate('window.externalOcclusion.group.hasPointerCapture(1)'),true);assert.equal(await evaluate('document.activeElement===window.externalOcclusion.group'),true);
  await up(p);await new Promise(resolve=>setTimeout(resolve,50));
  {const q=await point(50,30);await down(q);await up(q);}assert.equal((await evaluate('window.externalOcclusion.calls')).at(-1),'control','Unresolved geometry keeps existing native control behavior.');
  await evaluate('window.externalOcclusion.manager.destroy()');
  const nativeClipProbe = await evaluate(`(() => {
    const ns='http://www.w3.org/2000/svg', scene=document.querySelector('#scene');
    const svg=document.createElementNS(ns,'svg'); svg.innerHTML='<defs><mask id="stroke-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="60"><rect width="100" height="60" fill="white"/><path d="M10 30 Q50 -10 90 30" fill="none" stroke="black" stroke-width="16"/></mask><clipPath id="stroke-clip" clipPathUnits="userSpaceOnUse"><path d="M10 30 Q50 -10 90 30" fill="none" stroke="black" stroke-width="16"/></clipPath></defs>'; scene.append(svg);
    const mask=document.createElement('button');Object.assign(mask.style,{position:'absolute',left:'250px',top:'20px',width:'100px',height:'60px',mask:'url(#stroke-mask)',zIndex:'200'});mask.id='mask-probe';scene.append(mask);
    const clip=document.createElement('button');Object.assign(clip.style,{position:'absolute',left:'400px',top:'20px',width:'100px',height:'60px',clipPath:'url(#stroke-clip)',zIndex:'200'});clip.id='clip-probe';scene.append(clip);
    const r=scene.getBoundingClientRect(),scale=r.width/scene.offsetWidth; const hit=(x,y)=>document.elementFromPoint(r.left+x*scale,r.top+y*scale)?.id??'';
    const result={maskedStroke:hit(300,30), maskedOutside:hit(300,70),clipStroke:hit(450,30),clipOutside:hit(450,70)};mask.remove();clip.remove();svg.remove();return result;
  })()`);
  console.log('Native SVG mask/clip hit probe:',JSON.stringify(nativeClipProbe));
  const approximationProbe = await evaluate(`(() => {
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    path.setAttribute('d','M10 30 Q50 -30 90 30');path.setAttribute('fill','none');path.setAttribute('stroke','black');path.setAttribute('stroke-width','16');svg.append(path);document.body.append(svg);
    const samples=Array.from({length:5},(_,i)=>path.getPointAtLength(path.getTotalLength()*i/4));
    const quads=samples.slice(1).map((to,i)=>{const from=samples[i],dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy),nx=-dy/length*8,ny=dx/length*8;const p=document.createElementNS(ns,'path');p.setAttribute('d','M'+(from.x+nx)+' '+(from.y+ny)+' L'+(to.x+nx)+' '+(to.y+ny)+' L'+(to.x-nx)+' '+(to.y-ny)+' L'+(from.x-nx)+' '+(from.y-ny)+' Z');svg.append(p);return p;});
    let falsePositive=0,falseNegative=0;for(let x=10;x<=90;x+=2)for(let y=-10;y<=30;y+=2){const p=new DOMPoint(x,y),native=path.isPointInStroke(p),approx=quads.some(q=>q.isPointInFill(p));if(approx&&!native)falsePositive++;if(native&&!approx)falseNegative++;}svg.remove();return {falsePositive,falseNegative};
  })()`);
  assert.ok(approximationProbe.falsePositive>0 && approximationProbe.falseNegative>0, 'Coarse curve approximation must not be treated as exact native stroke.');
  console.log('Native curve vs sampled polygon correctness probe:',JSON.stringify(approximationProbe));

  const geometry = await evaluate(`(() => {const path=document.querySelector('path');return {stroke:typeof path.isPointInStroke, pathData:typeof path.getPathData, length:typeof path.getPointAtLength};})()`);
  assert.equal(geometry.stroke,'function'); assert.equal(geometry.length,'function');
  console.log(`Chromium external occlusion passed: SVG stroke, pass-through host button, logical z, focus and native capture. Geometry APIs: ${JSON.stringify(geometry)}`);
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
