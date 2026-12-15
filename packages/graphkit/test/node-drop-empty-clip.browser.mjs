import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'node-drop-hit-')); let server, chrome, socket;
try {
  const bundle = await build({ entryPoints: [resolve('packages/graphkit/test/node-drop-empty-clip.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
  const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:800px;height:600px"></div><pre id="result"></pre><script>${bundle.outputFiles[0].text}</script></body></html>`;
  server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(html); }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port;
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/#${process.env.WORKFLOW_TEST_ZOOM || ''}`], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(page => page.type === 'page' && page.url.includes(`:${port}`)); if (!target) await new Promise(resolve => setTimeout(resolve, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; const listener = event => { const value = JSON.parse(event.data); if (value.id !== id) return; socket.removeEventListener('message', listener); if (value.error || value.result.exceptionDetails) reject(Error(JSON.stringify(value))); else resolve(value.result); }; socket.addEventListener('message', listener); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async expression => { const end = Date.now() + 30000; let value; while (Date.now() < end) { value = await evaluate(expression); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); } throw Error(`Timed out: ${expression}`); };
  await call('Emulation.setDeviceMetricsOverride',{width:1200,height:1000,deviceScaleFactor:1,mobile:false});
  await wait("Boolean(document.querySelector('#result')?.textContent)");
  const output = await evaluate("document.querySelector('#result').textContent");
  if (output.startsWith('error ')) throw Error(output);
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const scenarios = [['path-empty','light',0],['parent-empty','light',0],['path-empty','open',0],['path-empty','closed',0],['late-empty','light',0],['pointer-none','light',0],['partial-visible','light',0],['default','light',0],['scene-visible','light',0],['scene-hidden','light',0],['scene-visible','open',0],['scene-hidden','open',0],['scene-visible','closed',0],['scene-hidden','closed',0],['scene-none','light',0],['scene-rotated','light',0],['scene-overlay-visible','light',0],['ancestor-visible','light',0],['ancestor-hidden','light',0],['partial-hidden-fallback','light',0],['partial-hidden-fallback','open',0],['partial-hidden-fallback','closed',0],['partial-visible','open',0],['partial-visible','closed',0],['partial-near','light',0],['partial-fraction','light',0],['partial-stroke-none','light',0],['partial-length','light',0],['query-count','light',0]];
  scenarios.push(['circle-visible','light',0],['circle-hidden','light',0],['circle-near','light',0],['circle-boundary-outside','light',0],['circle-visible','open',0],['circle-hidden','open',0],['circle-visible','closed',0],['circle-hidden','closed',0],['circle-hidden-controlled','light',0],['circle-view-box','light',0]);
  scenarios.push(['ellipse-visible','light',0],['ellipse-hidden','light',0],['ellipse-near','light',0],['ellipse-boundary-outside','light',0],['ellipse-visible','open',0],['ellipse-hidden','open',0],['ellipse-visible','closed',0],['ellipse-hidden','closed',0],['ellipse-hidden-controlled','light',0],['ellipse-view-box','light',0]);
  scenarios.push(['polygon-visible','light',0],['polygon-hidden','light',0],['polygon-near','light',0],['polygon-boundary-outside','light',0],['polygon-visible','open',0],['polygon-hidden','open',0],['polygon-visible','closed',0],['polygon-hidden','closed',0],['polygon-hidden-controlled','light',0],['polygon-evenodd-hidden','light',0],['polygon-horizontal-visible','light',0],['polygon-horizontal-hidden','light',0],['polygon-view-box','light',0]);
  scenarios.push(['stationary-hidden','light',0],['stationary-hidden','open',0],['stationary-hidden','closed',0],['stationary-hidden-controlled','light',0],['stationary-visible','light',0],['stationary-late-visible','light',0],['stationary-late-hidden','light',0],['stationary-ellipse','light',0],['stationary-polygon','light',0],['stationary-inset','light',0]);
  const chosen = process.env.WORKFLOW_TEST_ZOOM ? scenarios.filter(([mode]) => mode==='partial-visible' || mode==='partial-hidden-fallback' || (mode.startsWith('circle-') || mode.startsWith('ellipse-') || mode.startsWith('polygon-') || mode.startsWith('stationary-'))) : scenarios;
  for (const [mode, root, offset] of chosen) {
    await evaluate(`window.fixture.init(${JSON.stringify(mode)},${JSON.stringify(root)})`);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await evaluate(`window.fixture.clip(${JSON.stringify(mode==='stationary-late-hidden' ? 'stationary-none' : mode)})`);
    if(mode==='partial-hidden-fallback'||mode==='partial-near') await evaluate(`window.fixture.clip('partial-visible')`);
    if(mode==='query-count' || process.env.WORKFLOW_TEST_ZOOM || mode.startsWith('stationary-')) await evaluate('window.fixture.watchIntersections()');
    if(mode==='dash-gap') await evaluate('window.fixture.cssDash(0)');
    if(mode==='dash-offset') await evaluate('window.fixture.cssDash(-10)');
    const p=await evaluate('window.fixture.sample()'); if(mode==='partial-visible' || mode==='circle-visible' || mode==='ellipse-visible' || (mode==='polygon-visible' || mode==='polygon-horizontal-visible')) {const at=await evaluate(`window.fixture.point(${mode==='circle-visible' || mode==='ellipse-visible' || (mode==='polygon-visible' || mode==='polygon-horizontal-visible') ? 200 : 150})`);p.tx=at.x;p.ty=at.y;} if(mode==='partial-near') {const at=await evaluate('window.fixture.point(251)');p.tx=at.x;p.ty=at.y;}
    if(mode.startsWith('stationary-')) {const at=await evaluate(`window.fixture.point(${mode==='stationary-visible' ? 200 : 350})`);p.tx=at.x;p.ty=at.y;}
    if(mode.startsWith('scene-')||mode.startsWith('ancestor-')||mode==='partial-hidden-fallback'||mode==='partial-fraction'||mode==='partial-stroke-none'||mode==='partial-length'||mode==='query-count') { const at=await evaluate(`window.fixture.point(${['scene-visible','scene-overlay-visible','ancestor-visible','partial-stroke-none'].includes(mode) ? 150 : 350})`); p.tx=at.x;p.ty=at.y; }
    if((mode.startsWith('circle-') || mode.startsWith('ellipse-') || mode.startsWith('polygon-')) && !mode.endsWith('-visible')) { const at=await evaluate(`window.fixture.point(${mode.endsWith('-near') ? 329 : mode.endsWith('-boundary-outside') ? 331 : 350})`); p.tx=at.x;p.ty=at.y; }
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.sx,y:p.sy});
    await call('Input.dispatchMouseEvent',{type:'mousePressed',x:p.sx,y:p.sy,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.tx,y:p.ty+offset,button:'left',buttons:1});
    // View-box clips stay fixed while the path translates: the expected outcome is the native hit of the captured path.
    const viewBoxTruth = mode.endsWith('-view-box') ? await evaluate(`window.fixture.oracle(${p.tx},${p.ty+offset})`) : undefined;
    if(mode==='retarget') await evaluate('window.fixture.retarget()');
    if(mode==='replace') await evaluate('window.fixture.recreate()');
    if(mode==='width-up') await evaluate('window.fixture.changeWidth(30)');
    if(mode==='width-off') await evaluate('window.fixture.changeWidth(0)');
    if(mode==='stack-update') await evaluate('window.fixture.raise()');
    if(mode==='css') {await evaluate('window.fixture.css(40)'); await evaluate('window.fixture.watch()');}
    if(mode==='scene-none') await evaluate(`window.fixture.clip('late-scene-none')`);
    if(mode==='scene-overlay-visible') await evaluate('window.fixture.overlay()');
    if(mode==='late-empty') await evaluate(`window.fixture.clip('path-empty')`); if(mode==='pointer-none') await evaluate(`window.fixture.clip('pointer-none')`);
    if(mode==='stationary-late-visible') await evaluate("window.fixture.clip('stationary-none')"); if(mode==='stationary-late-hidden') await evaluate("window.fixture.clip('stationary-hidden')");
    if(!mode.startsWith('stationary-')) await evaluate(mode==='partial-length' ? 'window.fixture.shiftLength()' : mode.startsWith('polygon-horizontal-') ? 'window.fixture.shift(20)' : 'window.fixture.shift()');
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.tx,y:p.ty+offset,button:'left',buttons:0,clickCount:1});
    // partial-fraction is partial-hidden-fallback 0.1 px off integer: the native hit of its captured path is hidden too. It
    // expected a drop only because the integer certificate could not decide; the F33 captured-path probe now does.
    const requests = await evaluate('window.fixture.requests()'); const outsideAtZoomTwo = process.env.WORKFLOW_TEST_ZOOM === '2' && mode.endsWith('-boundary-outside'); const expected = viewBoxTruth !== undefined ? (viewBoxTruth ? ['low'] : []) : (mode.startsWith('stationary-') && !['stationary-visible','stationary-late-visible'].includes(mode)) || outsideAtZoomTwo || ['path-empty','parent-empty','late-empty','pointer-none','scene-hidden','ancestor-hidden','partial-hidden-fallback','partial-fraction','query-count','circle-hidden','circle-hidden-controlled','ellipse-hidden','ellipse-hidden-controlled','polygon-hidden','polygon-hidden-controlled','polygon-evenodd-hidden','polygon-horizontal-hidden'].includes(mode) ? [] : [mode === 'stack' ? 'high' : 'low']; assert.deepEqual(requests, expected, `${mode}/${root}`); if(viewBoxTruth !== undefined) console.log(`${mode} zoom=${process.env.WORKFLOW_TEST_ZOOM||1} native=${viewBoxTruth}`); if(mode==='query-count' || (mode.startsWith('stationary-') && !['stationary-visible','stationary-late-visible'].includes(mode)) || (process.env.WORKFLOW_TEST_ZOOM && !mode.startsWith('stationary-') && !['circle-view-box','circle-near','circle-boundary-outside','ellipse-view-box','ellipse-near','ellipse-boundary-outside','polygon-view-box','polygon-near','polygon-boundary-outside'].includes(mode))) assert.equal(await evaluate('window.fixture.intersectionCalls()'),1); if(process.env.WORKFLOW_TEST_ZOOM && ['circle-view-box','ellipse-view-box','polygon-view-box'].includes(mode)) assert.equal(await evaluate('window.fixture.intersectionCalls()'),0); if(mode==='circle-hidden-controlled' || mode==='ellipse-hidden-controlled' || mode==='polygon-hidden-controlled' || mode==='stationary-hidden-controlled') assert.deepEqual(await evaluate("window.fixture.canvas().graphState.getNode('m').position"),{x:100,y:200}); if(mode==='css') assert.deepEqual(await evaluate('window.fixture.observed()'), []);
  }
  await evaluate('window.fixture.canvas().destroy()');

} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const exited = new Promise(resolve => chrome.once('exit', resolve)); chrome.kill(); await exited; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
