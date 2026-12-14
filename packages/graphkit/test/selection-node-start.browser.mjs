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
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/selection-node-start.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}li::before{content:counter(list-item) ' '}li:first-child::after{content:'';counter-increment:list-item 2}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGBgAAAABQABpfZFQAAAAABJRU5ErkJggg==', 'base64');
  server = createServer((req, res) => { if (req.url === '/picture-red.svg' || req.url === '/picture-blue.svg') { res.writeHead(200, { 'content-type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${req.url.includes('red') ? 'red' : 'blue'}"/></svg>`); return; } if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); } else if (req.url === '/missing.png') { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); } }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  for (const controlled of [false,true]) {
    await evaluate(`window.fixture.setup(${controlled})`); const p=await evaluate('window.fixture.point()');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:8});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+150,y:p.y+80,button:'left',buttons:1,modifiers:8});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+150,y:p.y+80,button:'left',buttons:0,clickCount:1,modifiers:8});
    const actual=await evaluate('window.fixture.read()'); assert.ok(actual.phases.includes('start'),JSON.stringify(actual));
    assert.equal(actual.position.x,70); assert.equal(actual.position.y,80); assert.equal(actual.outcome, controlled?'proposed':'committed');
  }
  await evaluate("window.fixture.setup(false,'Shift','nopan')"); { const p=await evaluate('window.fixture.point()'); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:8}); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+30,y:p.y+30,button:'left',buttons:1,modifiers:8}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+30,y:p.y+30,button:'left',buttons:0,clickCount:1,modifiers:8}); assert.ok((await evaluate('window.fixture.read()')).phases.includes('start')); }
  for (const [key, modifier] of [['Shift',8],['Alt',1]]) {
    await evaluate(`window.fixture.setup(false,${JSON.stringify(key)})`); const p=await evaluate('window.fixture.point()');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:modifier}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1,modifiers:modifier});
    const clicked=await evaluate('window.fixture.read()'); assert.deepEqual(clicked.selected,['a']);assert.deepEqual(clicked.phases,[]);
    await evaluate(`window.fixture.setup(false,${JSON.stringify(key)},'nokey')`); const q=await evaluate('window.fixture.point()');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:q.x,y:q.y}); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:q.x,y:q.y,button:'left',buttons:1,clickCount:1,modifiers:modifier}); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:q.x+30,y:q.y,button:'left',buttons:1,modifiers:modifier}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:q.x+30,y:q.y,button:'left',buttons:0,clickCount:1,modifiers:modifier});
    const excluded=await evaluate('window.fixture.read()');assert.deepEqual(excluded.phases,[]);assert.equal(excluded.position.x,100);
  }
  await evaluate('window.fixture.setup(false)'); { const p=await evaluate('window.fixture.point()'); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:8}); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+10,y:p.y+10,button:'left',buttons:1,modifiers:8}); await evaluate('window.fixture.remove()'); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+10,y:p.y+10,button:'left',buttons:0,clickCount:1,modifiers:8}); const state=await evaluate('window.fixture.read()'); assert.equal(state.phases.at(-1),'end',JSON.stringify(state)); }
  for (const controlled of [false,true]) {
    await evaluate(`window.fixture.setup(${controlled})`); const p=await evaluate('window.fixture.edgePoint()'); assert.equal(p.hit,'e',JSON.stringify(p));
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y}); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:8}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',buttons:0,clickCount:1,modifiers:8});
    const clicked=await evaluate('window.fixture.read()'); assert.deepEqual(clicked.phases,[]); assert.equal(!!clicked.edgeSelected,!controlled);
    await evaluate(`window.fixture.setup(${controlled})`); const q=await evaluate('window.fixture.edgePoint()'); assert.equal(q.hit,'e');
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:q.x,y:q.y}); await call('Input.dispatchMouseEvent',{type:'mousePressed',x:q.x,y:q.y,button:'left',buttons:1,clickCount:1,modifiers:8}); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:q.x+120,y:q.y+50,button:'left',buttons:1,modifiers:8}); await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:q.x+120,y:q.y+50,button:'left',buttons:0,clickCount:1,modifiers:8});
    const selected=await evaluate('window.fixture.read()'); assert.deepEqual(selected.phases,['start','progress','end']);assert.equal(selected.outcome,controlled?'proposed':'committed');assert.equal(!!selected.edgeSelected,false);
  }
  await evaluate('window.fixture.setup(false);window.fixture.addControl()'); {const p=await evaluate('window.fixture.controlPoint()'); await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y});await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',buttons:1,clickCount:1,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+30,y:p.y+30,button:'left',buttons:1,modifiers:8});await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+30,y:p.y+30,button:'left',buttons:0,clickCount:1,modifiers:8});assert.deepEqual((await evaluate('window.fixture.read()')).phases,[]);}
  await evaluate('window.fixture.destroy()'); console.log('Keyed box selection begins on nodes and preserves controlled ownership, click, modifier and nokey.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
