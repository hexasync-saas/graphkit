import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-toolbar-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/resize-clipped-pane.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${encodeURIComponent(process.env.MODE ?? 'mouse')}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  const mode=process.env.MODE ?? 'mouse'; const touch=['touch','pinch','pinch-resume'].includes(mode);
  await call('Emulation.setDeviceMetricsOverride',{width:1100,height:800,deviceScaleFactor:1,mobile:false});
  if(touch) await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  const zoom=mode==='zoom-half'?.5:mode==='zoom-two'?2:1; await evaluate(`window.fixture.setup(${zoom})`);
  let p=await evaluate('window.fixture.point()'); if(mode==='style-change'){await evaluate('window.fixture.suppressNextClick()');await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',buttons:0,clickCount:1});await evaluate("window.fixture.setTarget('48px')");p=await evaluate('window.fixture.point(35)');} assert.equal(await evaluate(`document.elementFromPoint(${p.x},${p.y})?.getAttribute('data-workflow-scene')`),'');
  if(mode==='host-top') await evaluate(`window.fixture.addHostAction(${p.x},${p.y})`);
  if(touch){
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
    if(mode==='pinch'||mode==='pinch-resume'){
      const q={x:700,y:300};await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1},{...q,id:2}]});
      if(mode==='pinch-resume') await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[{...q,id:2}]});
      await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:mode==='pinch'?[{x:p.x-20,y:p.y,id:1},{x:q.x+20,y:q.y,id:2}]:[{x:p.x-20,y:p.y,id:1}]});
    }else await call('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+30,y:p.y,id:1}]});
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});await call('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',buttons:1,clickCount:1});
    if(mode!=='click'&&mode!=='host-top')await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+30,y:p.y,buttons:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+(mode==='click'||mode==='host-top'?0:30),y:p.y,button:'left',buttons:0,clickCount:1});
  }
  const value=await evaluate('window.fixture.read()');
  if(['mouse','zoom-half','zoom-two','touch','nopan','style-change','resize-start-viewport'].includes(mode))assert.equal(value.bounds.width,mode==='resize-start-viewport'?210:zoom===.5?260:zoom===2?215:230);
  else assert.equal(value.bounds.width,200);
  if(mode==='pinch')assert.ok(value.viewport.zoom>1); if(mode==='pinch-resume')assert.ok(value.viewport.x<30);
  if(mode==='click'||mode==='host-top')assert.equal(value.hostClicks,1);
  if(mode==='reentry')assert.equal(value.viewport.x,500);
  if(mode==='mouse'){assert.ok(value.events.includes('viewport:cancel'));assert.ok(value.events.includes('resize:resizeEnd:committed'));assert.equal(value.hostDowns,1);}
  await evaluate('window.fixture.destroy()'); console.log(`Clipped pane resize ${mode} passed.`);

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
