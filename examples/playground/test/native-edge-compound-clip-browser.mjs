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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-native-compound-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/native-edge-compound-clip-fixture.ts')], outfile: join(root, 'test/native-edge-compound-clip-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><body><div id="scene" style="position:relative;width:600px;height:400px;transform:translate(100px,100px) scale(2);transform-origin:0 0"><script type="module" src="/dist/native-edge-compound-clip-fixture.js"></script></div></body></html>');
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
  let ready=false;while(!ready&&Date.now()<timeout){try{ready=await evaluate('Boolean(window.nativeLift)')}catch{}if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}assert.ok(ready);
  const point=async(x,y)=>evaluate(`(() => {const r=document.querySelector('#scene').getBoundingClientRect(),scale=r.width/document.querySelector('#scene').offsetWidth;return {x:r.left+${x}*scale,y:r.top+${y}*scale};})()`);
  const down=async p=>{await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});};const up=async p=>call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});
  {const p=await point(30,1.2);const probe=await evaluate(`(() => {const e=window.nativeLift.edge;const out=[];for(const value of ['url(#lift-compound)','url(#lift-node-clip)','none']){e.style.clipPath=value;out.push({value,hit:document.elementFromPoint(${p.x},${p.y})?.id,computed:getComputedStyle(e).clipPath});}e.style.clipPath='';return out})()`);console.log('clip probe',JSON.stringify(probe));}
  for(const [x,y] of [[30,1.2],[50,0],[50,25],[-20,14.7]]){const p=await point(x,y);await down(p);await up(p);}
  const events=await evaluate('window.nativeLift.events');assert.deepEqual(events.map(event=>event.kind),['edge','node','control','edge']);assert.ok(events.every(event=>event.trusted&&!event.prevented));assert.equal(await evaluate('window.nativeLift.getClicks()'),2);assert.equal(await evaluate('window.nativeLift.getObservations()'),2);
  await evaluate("window.nativeLift.excludeControl(true)");{const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'control','A logically higher control wins after exclusion.');
  await evaluate("window.nativeLift.excludeControl(false)");
  {const p=await point(30,1.2);await down(p);assert.equal(await evaluate('document.activeElement===window.nativeLift.edge'),true,'Native edge focus needs no cancellation.');await up(p);}
  {const p=await point(30,1.2);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'right',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'right',clickCount:1});}assert.equal(await evaluate('window.nativeLift.getContexts()'),1);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.deepEqual(await evaluate('window.nativeLift.keys'),['Enter']);
  await call('Accessibility.enable');const ax=await call('Accessibility.getFullAXTree');assert.equal(ax.nodes.filter(node=>node.name?.value==='Select edge'&&node.role?.value==='button'&&!node.ignored).length,1);
  await evaluate('window.nativeLift.scene.append(window.nativeLift.second)');
  {const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'second-edge','Higher logical edge wins overlapping edge hit.');
  await evaluate(`window.nativeLift.second.style.zIndex='99'`);{const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge','Changing the second edge selection level updates native stacking.');
  {const p=await point(50,0);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'node','Higher node still wins against both lifted edges.');
  await evaluate('window.nativeLift.second.remove()');
  await evaluate('window.nativeLift.setCapture(true)');{const p=await point(30,1.2);await down(p);assert.equal(await evaluate('window.nativeLift.edge.hasPointerCapture(1)'),true);await evaluate(`window.nativeLift.excludeControl(true)`);assert.equal(await evaluate('window.nativeLift.edge.hasPointerCapture(1)'),true);await up(p);}await evaluate('window.nativeLift.setCapture(false);window.nativeLift.excludeControl(false)');
  const deep=await evaluate(`(() => {const ns='http://www.w3.org/2000/svg',defs=document.querySelector('#lift-layer defs');let previous='lift-node-clip';for(let i=0;i<128;i++){const clip=document.createElementNS(ns,'clipPath'),rect=document.createElementNS(ns,'rect');clip.id='chain-'+i;clip.setAttribute('clipPathUnits','userSpaceOnUse');rect.setAttribute('x','-1000');rect.setAttribute('y','-1000');rect.setAttribute('width','2000');rect.setAttribute('height','2000');rect.setAttribute('clip-path','url(#'+previous+')');clip.append(rect);defs.append(clip);previous=clip.id;}document.querySelector('#lift-compound rect').setAttribute('clip-path','url(#'+previous+')');return previous;})()`);
  {const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge','Nested clip reference chain keeps the native stroke hit.');
  await evaluate(`document.querySelector('#lift-compound rect').setAttribute('clip-path','url(#lift-node-clip)')`);
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});{const p=await point(30,1.2);await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}await call('Emulation.setTouchEmulationEnabled',{enabled:false});assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge');
  console.log('Chromium compound native path prototype passed: source event identity, z exclusions, focus, AX, capture and touch.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
