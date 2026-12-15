import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'workflow-shortcuts-radius-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/shortcuts-capture.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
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
  for (const mode of ['light','open']) {
    await evaluate(`document.querySelector('#host').style.setProperty('--graphkit-shortcuts-shadow','rgb(4, 5, 6)');window.fixture.init('${mode}')`);
    assert.equal((await evaluate('window.fixture.read()')).shadow,'rgb(4, 5, 6) 0px 24px 60px -16px');
    for(const key of ['Escape','Tab']) {await call('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,windowsVirtualKeyCode:key==='Tab'?9:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:key==='Tab'?9:27});}
    const held=await evaluate('window.fixture.read()');assert.equal(held.open,true);assert.equal(held.focusInside,true);assert.deepEqual(held.calls,[{key:'Escape',trusted:true,prevented:true},{key:'Tab',trusted:true,prevented:true}]);
    await evaluate('window.fixture.allow()');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});const closed=await evaluate('window.fixture.read()');assert.equal(closed.open,false);assert.equal(closed.outside,true);
  }
  await evaluate("window.fixture.init('light');document.querySelector('#host').style.cssText='--graphkit-kbd-fill:rgb(1, 2, 3);--graphkit-kbd-padding:2px 5px;--graphkit-kbd-border-width:2px;--graphkit-kbd-font-weight:700;--graphkit-font-mono:monospace'");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog] kbd')).backgroundColor"),'rgb(1, 2, 3)');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog] kbd')).padding"),'2px 5px');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog] kbd')).borderTopWidth"),'2px');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog] kbd')).fontWeight"),'700');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog] kbd')).fontFamily"),'monospace');
  await evaluate("document.querySelector('#host').style.cssText='--graphkit-shortcuts-backdrop:rgb(11, 12, 13);--graphkit-shortcuts-bg:rgb(21, 22, 23);--graphkit-shortcuts-fg:rgb(31, 32, 33);--graphkit-shortcuts-border:rgb(41, 42, 43);--graphkit-shortcuts-muted:rgb(51, 52, 53);--graphkit-chrome-radius:7px;--graphkit-chrome-font-size:19px;--graphkit-kbd-bg:rgb(61, 62, 63);--graphkit-kbd-fg:rgb(71, 72, 73)'");
  for (const [selector, property, expected] of [
    ['[data-workflow-shortcuts]', 'backgroundColor', 'rgb(11, 12, 13)'],
    ['[role=dialog]', 'backgroundColor', 'rgb(21, 22, 23)'],
    ['[role=dialog]', 'color', 'rgb(31, 32, 33)'],
    ['[role=dialog]', 'borderTopColor', 'rgb(41, 42, 43)'],
    ['[role=dialog]', 'borderRadius', '7px'],
    ['[role=dialog]', 'fontSize', '19px'],
    ['[role=dialog] h3', 'color', 'rgb(51, 52, 53)'],
    ['[role=dialog] kbd', 'backgroundColor', 'rgb(61, 62, 63)'],
    ['[role=dialog] kbd', 'color', 'rgb(71, 72, 73)'],
  ]) assert.equal(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)}))[${JSON.stringify(property)}]`), expected);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog]')).boxShadow"),'none');
  await evaluate("document.querySelector('#host').style.setProperty('--graphkit-shortcuts-shadow','rgb(4, 5, 6)')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog]')).boxShadow"),'rgb(4, 5, 6) 0px 24px 60px -16px');
  await evaluate("document.head.insertAdjacentHTML('beforeend','<style id=host-shadow>[role=dialog] { box-shadow: 1px 2px 3px rgb(9, 8, 7) }</style>')");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog]')).boxShadow"),'rgb(9, 8, 7) 1px 2px 3px 0px');
  await evaluate("document.querySelector('[role=dialog]').style.boxShadow='3px 4px 5px rgb(6, 7, 8)'");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('[role=dialog]')).boxShadow"),'rgb(6, 7, 8) 3px 4px 5px 0px');
  await evaluate("document.querySelector('#host-shadow').remove();document.querySelector('#host').style.cssText=''");
  await evaluate("window.fixture.init('closed')");await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});const closed=await evaluate('window.fixture.read()');assert.equal(closed.open,false);assert.deepEqual(closed.calls,[]);assert.equal(closed.outside,true);
  await evaluate("window.fixture.init('light');window.fixture.allow();window.fixture.stopTab();window.fixture.focusLast()");
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});const trapped=await evaluate('window.fixture.read()');assert.equal(trapped.open,true);assert.equal(trapped.focusInside,true);assert.equal(trapped.afterFocus,0);
  await evaluate('window.fixture.destroy()');console.log('Trusted shortcuts capture honors host in light/open roots and keeps closed-root baseline.');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
