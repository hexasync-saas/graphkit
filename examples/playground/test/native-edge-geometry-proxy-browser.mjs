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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-native-geometry-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/native-edge-geometry-proxy-fixture.ts')], outfile: join(root, 'test/native-edge-geometry-proxy-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><body><div id="scene" style="position:relative;width:600px;height:400px;transform:translate(100px,100px) scale(2);transform-origin:0 0"><script type="module" src="/dist/native-edge-geometry-proxy-fixture.js"></script></div></body></html>');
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
  let ready=false;while(!ready&&Date.now()<timeout){try{ready=await evaluate('Boolean(window.nativeProxy)')}catch{}if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}assert.ok(ready);
  const point=async(x,y)=>evaluate(`(() => {const r=document.querySelector('#scene').getBoundingClientRect(),scale=r.width/document.querySelector('#scene').offsetWidth;return {x:r.left+${x}*scale,y:r.top+${y}*scale};})()`);
  const down=async p=>{await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});};const up=async p=>call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});
  for(const [x,y] of [[30,1.2],[50,0],[50,25],[-20,14.7]]){const p=await point(x,y);await down(p);await up(p);}
  const events=await evaluate('window.nativeProxy.events'); console.log('Native proxy initial events:',JSON.stringify(events));
  assert.deepEqual(events.map(item=>item.kind),['edge','node','control','edge']);
  assert.deepEqual(events.filter(item=>item.kind==='edge').map(item=>item.target),['proxy','original']);assert.ok(events.every(item=>item.trusted));assert.equal(await evaluate('window.nativeProxy.getObservations()'),2);
  assert.deepEqual(await evaluate('window.nativeProxy.clicks'),['proxy','original'],'Source edge click listener runs once per native click.');
  assert.deepEqual(await evaluate("window.nativeProxy.mousedowns.filter(x=>x.target==='edge').map(x=>x.prevented)"),[true,false],'Focus preservation changes mousedown.defaultPrevented for the proxy.');  {const p=await point(30,1.2);await down(p);console.log('focus after proxy down:',await evaluate('document.activeElement?.id'));await up(p);console.log('focus after proxy click:',await evaluate('document.activeElement?.id'));}
  {const p=await point(-20,14.7);await down(p);console.log('focus after original down:',await evaluate('document.activeElement?.id'));await up(p);console.log('focus after original click:',await evaluate('document.activeElement?.id'));}

  {const p=await point(30,1.2);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'right',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'right',clickCount:1});}assert.deepEqual(await evaluate('window.nativeProxy.context'),['proxy'],'Native contextmenu reaches the source listener once.');
  await call('Accessibility.enable'); const ax=await call('Accessibility.getFullAXTree'); const named=ax.nodes.filter(node=>node.name?.value==='Select edge'&&!node.ignored); console.log('AX matches:',JSON.stringify(named.map(n=>({role:n.role?.value,ignored:n.ignored,backend:n.backendDOMNodeId}))), 'active',await evaluate('document.activeElement?.outerHTML')); assert.equal(named.filter(n=>n.role?.value==='button').length,1,'Proxy must not duplicate the accessible edge.');
  await evaluate('window.nativeProxy.setCaptureProbe(true)');{const p=await point(30,1.2);await down(p);console.log('Source-edge capture probe:',JSON.stringify(await evaluate(`({source:window.nativeProxy.edge.hasPointerCapture(1),proxy:window.nativeProxy.proxy.hasPointerCapture(1),error:window.nativeProxy.getCaptureError()})`)));await up(p);}await evaluate('window.nativeProxy.setCaptureProbe(false)');
  await evaluate('window.nativeProxy.setCaptureProbe(true)');{const p=await point(30,1.2);await down(p);assert.equal(await evaluate('window.nativeProxy.edge.hasPointerCapture(1)'),true);await evaluate('window.nativeProxy.proxySvg.remove()');assert.equal(await evaluate('window.nativeProxy.edge.hasPointerCapture(1)'),true,'Removing the proxy retains capture on the connected original edge.');await up(p);}await evaluate('window.nativeProxy.scene.append(window.nativeProxy.proxySvg);window.nativeProxy.setCaptureProbe(false)');
  await evaluate('window.nativeProxy.edge.focus()');assert.equal(await evaluate('document.activeElement===window.nativeProxy.edge'),true,'Original accessible edge retains keyboard focus.');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.deepEqual(await evaluate('window.nativeProxy.keys'),['Enter'],'Keyboard targets only the accessible original path.');
  const hitAt=async(x,y)=>{const p=await point(x,y);return evaluate(`document.elementFromPoint(${p.x},${p.y})?.id??''`);};
  assert.notEqual(await hitAt(300,30),'second-use','Duplicate document IDs reference the first canvas geometry.');
  await evaluate(`window.nativeProxy.secondGeometry.id='edge-geometry-only-2';window.nativeProxy.secondUse.setAttribute('href','#edge-geometry-only-2')`);
  assert.equal(await hitAt(300,30),'second-use','A unique ID keeps the second canvas geometry isolated.');
  const edgeAt=async(x,y)=>{const p=await point(x,y);return evaluate(`document.elementFromPoint(${p.x},${p.y})?.closest('[data-edge-hit]')?.getAttribute('data-edge-hit')??null`);};
  assert.equal(await edgeAt(30,13),null,'Original narrow hit stroke does not include a point 12px off the centerline.');
  await evaluate(`window.nativeProxy.edge.setAttribute('stroke-width','30');document.querySelector('#edge-geometry-only').setAttribute('stroke-width','30')`);
  assert.equal(await evaluate(`window.nativeProxy.edge.isPointInStroke(new DOMPoint(30,13))`),true); assert.equal(await edgeAt(30,13),'edge','The geometry proxy receives the widened native stroke.');
  await evaluate(`window.nativeProxy.edge.setAttribute('stroke-width','16');document.querySelector('#edge-geometry-only').setAttribute('stroke-width','16')`);
  await evaluate(`window.nativeProxy.edge.setAttribute('d','M-50 50 Q50 -10 150 50');document.querySelector('#edge-geometry-only').setAttribute('d','M-50 50 Q50 -10 150 50')`);
  {const p=await point(30,21.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeProxy.events')).at(-1).kind,'edge','Updated path geometry is used for native hit testing.');
  await evaluate(`window.nativeProxy.edge.setAttribute('d','M-50 30 Q50 -30 150 30');document.querySelector('#edge-geometry-only').setAttribute('d','M-50 30 Q50 -30 150 30')`);
  await evaluate(`window.nativeProxy.edge.setAttribute('transform','translate(10 5)');document.querySelector('#edge-geometry-only').setAttribute('transform','translate(10 5)')`);
  {const p=await point(40,6.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeProxy.events')).at(-1).kind,'edge','Matching path transforms preserve native hit geometry.');
  await evaluate(`window.nativeProxy.edge.removeAttribute('transform');document.querySelector('#edge-geometry-only').removeAttribute('transform')`);
  await evaluate(`document.querySelector('#edge-geometry-only').remove()`);assert.equal(await edgeAt(30,1.2),null,'Removing referenced geometry removes the proxy hit.');
  await evaluate(`(() => {const geometry=window.nativeProxy.edge.cloneNode(false);geometry.id='edge-geometry-only';for(const name of ['data-edge-hit','role','aria-label','tabindex'])geometry.removeAttribute(name);window.nativeProxy.edge.parentElement.querySelector('defs').append(geometry);})()`);assert.equal(await edgeAt(30,1.2),'edge','Recreated geometry restores the proxy hit.');
  for(const scale of [.5,1,4]) {await evaluate(`document.querySelector('#scene').style.transform='translate(100px,100px) scale(${scale})'`);const p=await point(30,1.2);await down(p);await up(p);assert.equal((await evaluate('window.nativeProxy.events')).at(-1).kind,'edge',`proxy stroke hit at zoom ${scale}`);}
  await evaluate(`document.querySelector('#scene').style.transform='translate(100px,100px) scale(2)'`);
  const p=await point(50,25);await down(p);assert.equal(await evaluate('window.nativeProxy.control.hasPointerCapture(1)'),true);await evaluate("document.querySelector('#exclude-node path').setAttribute('d','M-1000 -1000 H1000 V1000 H-1000 Z')");assert.equal(await evaluate('window.nativeProxy.control.hasPointerCapture(1)'),true);await up(p);
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});{const p=await point(30,1.2);await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  assert.equal((await evaluate('window.nativeProxy.events')).at(-1).kind,'edge');
  const details=await evaluate(`({tabStops:document.querySelectorAll('[data-edge-hit][tabindex="0"]').length,proxyHidden:window.nativeProxy.proxySvg.getAttribute('aria-hidden'),active:document.activeElement?.id})`);assert.equal(details.tabStops,1);assert.equal(details.proxyHidden,'true');
  console.log('Chromium native edge proxy prototype passed: actual SVG curve, occluding node, trusted mouse/touch, focus and capture.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
