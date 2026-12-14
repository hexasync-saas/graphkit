import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const mode = process.env.PANEL_MODE ?? 'fallback'; if (!['fallback','native'].includes(mode)) throw Error('PANEL_MODE must be fallback or native.');
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-pane-events-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/canvas-a11y-locale.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/${mode === 'fallback' ? '?fallback' : ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await call('Emulation.setDeviceMetricsOverride', { width: 600, height: 800, deviceScaleFactor: 1, mobile: false });
  await wait('Boolean(window.canvas && document.querySelector("[data-node-id=a]"))');
  const result = await evaluate(`(()=>{const node=document.querySelector('[data-node-id=a]'); node.focus(); canvas.trace('a',{direction:'out',depth:1}); canvas.setTexts({accessibility:{nodeRelations:(name, incoming, outgoing)=>name+' → '+outgoing.join(','),traceIncluded:'Trong'}}); return {name:node.getAttribute('aria-label'),trace:node.getAttribute('aria-description'),focus:document.activeElement===node,multi:document.querySelector('[role=listbox]').getAttribute('aria-multiselectable')}})()`);
  assert.deepEqual(result,{name:'A → B',trace:'Trong',focus:true,multi:'true'});
  const descriptions = await evaluate(`(()=>{
    const read=()=>{const node=document.querySelector('[data-node-id=a]'), id=node.getAttribute('aria-describedby'); return {disabled:node.getAttribute('aria-disabled'), description:id ? document.getElementById(id)?.textContent : null};};
    canvas.graphState.updateNode('a',{selectable:false}); const disabled=read();
    canvas.graphState.updateNode('a',{selectable:undefined}); const restored=read();
    canvas.interaction.setFlags({elementsSelectable:false}); const globalDisabled=read();
    canvas.setAccessibility({ariaLabelConfig:{'node.a11yDescription.default':'Host instructions'}}); const custom=read();
    return {disabled,restored,globalDisabled,custom};
  })()`);
  assert.deepEqual(descriptions, {
    disabled:{disabled:'true',description:null},
    restored:{disabled:'false',description:'Press space to select a node.'},
    globalDisabled:{disabled:'true',description:null},
    custom:{disabled:'true',description:'Host instructions'},
  });
  console.log('Canvas accessibility locale and selection semantics checked in Chromium.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
