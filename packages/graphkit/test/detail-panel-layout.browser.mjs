import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-detail-layout-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/detail-panel-layout.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.value;
  await call('Runtime.enable');
  const deadline2 = Date.now()+10000;
  while (!await evaluate('Boolean(window.fixture)')) { if(Date.now()>deadline2) throw Error('not ready'); await new Promise(r=>setTimeout(r,30)); }
  const fallbackShadow=await evaluate(`(() => { const style=document.createElement('style');style.textContent='[data-workflow-detail-panel] button{box-shadow:rgb(1, 2, 3) 0px 0px 4px}';document.head.append(style);const b=document.querySelector('[data-workflow-detail-panel] button');b.style.boxShadow='var(--absent-focus-ring,revert-layer)';const result=getComputedStyle(b).boxShadow;b.style.removeProperty('box-shadow');style.remove();return result;})()`); assert.match(fallbackShadow,/rgb\(1, 2, 3\)/);
  const light=await evaluate('window.fixture.read()');assert.equal(light.headerPadding,'16px');assert.equal(light.border,'1px');assert.equal(light.bodyPadding,'16px');assert.equal(light.closeInside,true);assert.equal(light.kindBelow,true);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...light.button,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...light.button,button:'left',clickCount:1});assert.equal((await evaluate('window.fixture.read()')).clicks,1);
  await evaluate("document.querySelector('#host').style.cssText += ';--graphkit-panel-bg:rgb(11, 21, 31);--graphkit-panel-fg:rgb(241, 231, 221);--graphkit-panel-border:rgb(41, 51, 61);--graphkit-panel-muted:rgb(71, 81, 91);--graphkit-panel-head-padding:3px 5px;--graphkit-panel-radius:9px;--graphkit-panel-badge-bg:rgb(12, 22, 32);--graphkit-panel-badge-fg:rgb(242, 232, 222)'");
  await evaluate("document.querySelector('#host').style.setProperty('--graphkit-focus-outline','3px solid rgb(9, 8, 7)');document.querySelector('#host').style.setProperty('--graphkit-focus-outline-offset','4px')");
  await evaluate("document.querySelector('[data-workflow-detail-content] button').focus()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',modifiers:8}); await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',modifiers:8});
  assert.equal(await evaluate("document.activeElement===document.querySelector('[data-workflow-detail-panel] button')"),true); assert.equal(await evaluate("document.activeElement.matches(':focus-visible')"),true);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-panel] button')).outlineWidth"),'3px');
  const focusEvidence=await evaluate("(() => {const b=document.querySelector('[data-workflow-detail-panel] button');return {active:document.activeElement===b,visible:b.matches(':focus-visible'),offset:b.style.outlineOffset,computed:getComputedStyle(b).outlineOffset}})()"); assert.equal(focusEvidence.computed,'4px',JSON.stringify(focusEvidence));
  await evaluate("document.querySelector('#host').style.setProperty('--graphkit-focus-ring','rgb(6, 7, 8) 0px 0px 4px')"); assert.match(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-panel] button')).boxShadow"),/rgb\(6, 7, 8\)/);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-panel]')).backgroundColor"),'rgb(11, 21, 31)');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-panel]')).color"),'rgb(241, 231, 221)');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-panel]').firstElementChild).padding"),'3px 5px');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-kind]')).color"),'rgb(71, 81, 91)');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workflow-detail-icon]').firstElementChild).backgroundColor"),'rgb(12, 22, 32)');
  await evaluate("for (const k of ['bg','fg','border','muted','head-padding','radius','badge-bg','badge-fg']) document.querySelector('#host').style.removeProperty('--graphkit-panel-'+k)");
  await evaluate("window.fixture.theme('dark');window.fixture.narrow()");const dark=await evaluate('window.fixture.read()');assert.equal(dark.closeInside,true);assert.equal(dark.kindBelow,true);assert.notEqual(dark.kindColor,light.kindColor);
  await evaluate('window.fixture.destroy()');console.log('Detail panel keeps form action, heading and spacing in light/dark and narrow width.');


} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
