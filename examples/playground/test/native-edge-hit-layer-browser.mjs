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
const userDataDir = await mkdtemp(join(tmpdir(), 'workflow-native-hit-layer-'));
let server; let chrome; let socket; let chromeError;
try {
  const bundle = await build({ entryPoints: [join(root, 'test/native-edge-hit-layer-fixture.ts')], outfile: join(root, 'test/native-edge-hit-layer-fixture.js'), bundle: true, format: 'esm', write: false, logLevel: 'silent', alias: { '@beehexa/graphkit/theme.css': join(root, '../../packages/graphkit/styles/theme.css'), '@beehexa/graphkit': join(root, '../../packages/graphkit/src/index.ts') } });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents]));
  files.set('/', '<!doctype html><html><body><div id="scene" style="position:relative;width:600px;height:400px;transform:translate(100px,100px) scale(2);transform-origin:0 0"><script type="module" src="/dist/native-edge-hit-layer-fixture.js"></script></div></body></html>');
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
  for(const [x,y] of [[30,1.2],[50,0],[50,25],[-20,14.7]]){const p=await point(x,y);await down(p);await up(p);}
  const events=await evaluate('window.nativeLift.events');assert.deepEqual(events.map(event=>event.kind),['edge','node','control','edge']);assert.ok(events.every(event=>event.trusted&&!event.prevented));assert.equal(await evaluate('window.nativeLift.getClicks()'),2);assert.equal(await evaluate('window.nativeLift.getObservations()'),2);
  await evaluate("window.nativeLift.excludeControl(true)");{const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'control','A logically higher control wins after exclusion.');
  await evaluate("window.nativeLift.excludeControl(false)");
  {const p=await point(30,1.2);await down(p);assert.equal(await evaluate('document.activeElement===window.nativeLift.edge'),true,'Native edge focus needs no cancellation.');await up(p);}
  {const p=await point(30,1.2);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'right',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'right',clickCount:1});}assert.equal(await evaluate('window.nativeLift.getContexts()'),1);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.deepEqual(await evaluate('window.nativeLift.keys'),['Enter']);
  await call('Accessibility.enable');const ax=await call('Accessibility.getFullAXTree');assert.equal(ax.nodes.filter(node=>node.name?.value==='Select edge'&&node.role?.value==='button'&&!node.ignored).length,1);
  await evaluate('window.nativeLift.installHost()');{const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'host','Exact host filled outline wins over lifted edge.');await evaluate('window.nativeLift.removeHost()');
  await evaluate(`window.nativeLift.edge.setAttribute('stroke-width','30');window.nativeLift.manager.update('edge',{...window.nativeLift.edgeSpec,strokeWidth:30})`);
  assert.equal(await evaluate('window.nativeLift.edge.isPointInStroke(new DOMPoint(30,13))'),true);{const p=await point(30,13);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge','Dynamic stroke width retains native hit.');
  await evaluate(`window.nativeLift.edge.setAttribute('stroke-width','16');window.nativeLift.edge.setAttribute('d','M-50 50 Q50 -10 150 50');window.nativeLift.manager.update('edge',{...window.nativeLift.edgeSpec,geometry:{start:{x:-50,y:50},segments:[{type:'Q',control:{x:50,y:-10},to:{x:150,y:50}}]}})`);
  {const p=await point(30,21.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge','Updated route uses its native path.');
  await evaluate(`window.nativeLift.edge.setAttribute('d','M-50 30 Q50 -30 150 30');window.nativeLift.edge.setAttribute('transform','translate(10 5)');window.nativeLift.manager.update('edge',{...window.nativeLift.edgeSpec,transform:{a:1,b:0,c:0,d:1,e:10,f:5}})`);
  {const p=await point(40,6.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge','Affine path transform retains exact native hit.');
  await evaluate(`window.nativeLift.edge.removeAttribute('transform');window.nativeLift.manager.update('edge',window.nativeLift.edgeSpec)`);
  await evaluate('window.nativeLift.attachSecond()');
  {const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'second-edge','Higher logical edge wins overlapping edge hit.');
  await evaluate(`window.nativeLift.manager.update('second',{...window.nativeLift.secondSpec,raisedZIndex:99,visible:true})`);{const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge','Changing the second edge selection level updates native stacking.');
  {const p=await point(50,0);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'node','Higher node still wins against both lifted edges.');
  await evaluate('window.nativeLift.detachSecond()');
  await evaluate('window.nativeLift.setCapture(true)');{const p=await point(30,1.2);await down(p);assert.equal(await evaluate('window.nativeLift.edge.hasPointerCapture(1)'),true);await evaluate(`window.nativeLift.excludeControl(true)`);assert.equal(await evaluate('window.nativeLift.edge.hasPointerCapture(1)'),true);await up(p);}await evaluate('window.nativeLift.setCapture(false);window.nativeLift.excludeControl(false)');
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});{const p=await point(30,1.2);await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}await call('Emulation.setTouchEmulationEnabled',{enabled:false});assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'edge');
  await evaluate('window.nativeLift.setCapture(true)');{const p=await point(30,1.2);await down(p);assert.equal(await evaluate('window.nativeLift.edge.hasPointerCapture(1)'),true);await evaluate(`window.nativeLift.manager.setBlockers([window.nativeLift.nodeBlock,{id:'unknown',zIndex:9,bounds:{x:20,y:-10,width:30,height:30},hit:{type:'unresolved',reason:'unknown native region'}}])`);assert.equal(await evaluate('window.nativeLift.edge.hasPointerCapture(1)'),true,'Fallback preserves existing native capture.');assert.equal(await evaluate('document.activeElement===window.nativeLift.edge'),true);await up(p);}await evaluate('window.nativeLift.setCapture(false)');
  assert.equal(await evaluate('window.nativeLift.manager.getUnresolvedEdges()[0].edgeId'),'edge');
  {const p=await point(30,1.2);await down(p);await up(p);}assert.equal((await evaluate('window.nativeLift.events')).at(-1).kind,'control','Unresolved geometry preserves the previous hit-layer ordering.');
  await evaluate('window.nativeLift.manager.setBlockers([window.nativeLift.nodeBlock])');
  const ids=await evaluate(`(()=>{const a=window.nativeLift.edge.closest('[data-workflow-native-edge-hit-layer]'),b=window.nativeLift.independentEdge.closest('[data-workflow-native-edge-hit-layer]');return [a.id,b.id]})()`);assert.notEqual(ids[0],ids[1],'Instances use document-unique clip IDs.');
  await evaluate('window.nativeLift.manager.destroy()');
  {const p=await point(250,90);await down(p);await up(p);}assert.equal(await evaluate('window.nativeLift.getIndependentCount()'),1,'Second instance remains interactive after first is destroyed.');await evaluate('window.nativeLift.independentManager.destroy()');
  const strokeClip=await evaluate(`(()=>{const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.style.cssText='position:fixed;left:0;top:200px;width:200px;height:100px;z-index:9999';svg.innerHTML='<defs><clipPath id="stroke-clip-research"><path d="M 10 30 L 150 30" fill="none" stroke="black" stroke-width="20"/></clipPath></defs><rect id="stroke-clip-target" x="0" y="0" width="180" height="60" fill="red" clip-path="url(#stroke-clip-research)"/><path id="stroke-clip-source" d="M 10 30 L 150 30" fill="none" stroke="transparent" stroke-width="20" pointer-events="none"/>';document.body.append(svg);const source=svg.querySelector('#stroke-clip-source');const result={native:source.isPointInStroke(new DOMPoint(50,30)),target:document.elementFromPoint(50,230)?.id};svg.remove();return result})()`);
  assert.equal(strokeClip.native,true);assert.notEqual(strokeClip.target,'stroke-clip-target','A stroked path in an SVG clipPath does not expose its native stroke region.');
  const flattened=await evaluate(`(()=>{const ns='http://www.w3.org/2000/svg';const box=document.createElement('div');box.style.cssText='position:fixed;left:0;top:200px;width:180px;height:60px;z-index:9999';const svg=document.createElementNS(ns,'svg');svg.dataset.workflowEdgeLayer='1';svg.style.cssText='display:contents;position:absolute;z-index:1;width:180px;height:60px';svg.innerHTML='<path id="flatten-edge" d="M 10 30 L 150 30" fill="none" stroke="red" stroke-width="20" style="pointer-events:stroke;position:relative;z-index:100"/>';const button=document.createElement('button');button.id='flatten-control';button.style.cssText='position:absolute;left:0;top:0;width:180px;height:60px;z-index:10';box.append(svg,button);document.body.append(box);const path=svg.querySelector('path');const result={target:document.elementFromPoint(50,230)?.id,display:getComputedStyle(svg).display,selector:path.matches('svg[data-workflow-edge-layer] > path'),native:path.isPointInStroke(new DOMPoint(50,30))};box.remove();return result})()`);
  console.log('SVG display:contents stacking probe:',JSON.stringify(flattened));
  assert.equal(flattened.display,'none');assert.equal(flattened.target,'flatten-control');assert.equal(flattened.native,false);
  console.log('Chromium standalone native hit layer passed: source event identity, z exclusions, focus, AX, capture and touch.');
  }
} finally {
  socket?.close();
  if (chrome) { chrome.kill('SIGTERM'); await new Promise(resolve => { if (chrome.exitCode !== null || chrome.signalCode !== null || chromeError) { resolve(); return; } const timer = setTimeout(resolve, 10000); chrome.once('exit', () => { clearTimeout(timer); resolve(); }); }); }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(userDataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
