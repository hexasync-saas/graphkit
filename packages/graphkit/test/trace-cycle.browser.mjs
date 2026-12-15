import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-zoom-tab-')); let server, chrome, socket;
try {
  const bundle = await build({entryPoints: [resolve('packages/graphkit/test/trace-cycle.browser.fixture.ts')], bundle: true, write: false, format: 'esm', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script type="module">${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/?mode=${process.env.MODE??'managed'}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable'); await call('Emulation.setDeviceMetricsOverride',{width:1000,height:800,deviceScaleFactor:1,mobile:false});
  const readyDeadline=Date.now()+10000;while(!await evaluate("Boolean(window.fixture)")){if(Date.now()>readyDeadline)throw Error('not ready');await new Promise(r=>setTimeout(r,30));}const same=(r,label)=>{assert.deepEqual(r.got,{n:r.want.n,e:r.want.e},label);assert.deepEqual(r.api,r.want.api,label+' api');};
for(const id of ['a','c','d'])for(const direction of ['out','in','both'])for(const depth of [1,2,3,'all']){same(await evaluate(`window.fixture.run(${JSON.stringify(id)},${JSON.stringify({direction,depth})})`),`${id} ${direction} ${depth}`);}
// Cycle closes: all-depth trace from a in both directions reaches the whole strongly connected part plus tail, never f.
let r=await evaluate(`window.fixture.run('a',{direction:'both',depth:'all'})`);assert.equal(r.got.n.f,'false');assert.equal(r.got.n.e,'true');
// Self-loop on the traced node is included for every direction.
for(const direction of ['out','in']){r=await evaluate(`window.fixture.run('c',{direction:'${direction}',depth:'all'})`);assert.equal(r.got.e.cc,'true',direction);}
// Hover a node inside the traced cycle and one outside; trace membership must not change, resting opacity returns after leaving.
r=await evaluate(`window.fixture.run('a',{direction:'out',depth:1})`);const traced=r.got;const rest=await evaluate('window.fixture.opacities()');assert.notEqual(rest.d,'1');
for(const id of ['b','d']){const p=await evaluate(`window.fixture.point('${id}')`);await call('Input.dispatchMouseEvent',{type:'mouseMoved',...p});const during=await evaluate('window.fixture.dom()');assert.deepEqual(during,traced,'hover '+id);assert.equal((await evaluate('window.fixture.opacities()'))[id],'1','hover opacity '+id);}
await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:990,y:790});assert.deepEqual(await evaluate('window.fixture.opacities()'),rest,'opacity restored');
// Graph mutation breaking the cycle re-runs the active trace against the new graph.
await evaluate(`window.fixture.run('a',{direction:'both',depth:'all'})`);const mutated=await evaluate('window.fixture.mutate()');const want=await evaluate(`window.fixture.oracle('a',{direction:'both',depth:'all'})`);assert.deepEqual(mutated,{n:want.n,e:want.e},'after mutation');
console.log('trace-cycle ok',process.env.MODE??'managed');
await evaluate('window.fixture.destroy()');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
