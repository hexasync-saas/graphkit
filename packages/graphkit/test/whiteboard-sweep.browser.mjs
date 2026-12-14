// F38: continuous eraser sweeps that miss the native midpoint. Asserts current geometry only;
// sweeps stay off edge ends so arrowhead geometry (pending decision 6) is not exercised.
// Bundled against vanilla src (dist may be stale and ship the pre-decision-6 head).
// Sweeps run 12 flow px off the centerline: beyond the 8/zoom brush (playground intentionally erases
// anything within the brush of the centerline, demo/whiteboard.ts:38-39) but within the 20px painted stroke reach.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'whiteboard-sweep-')); let server, chrome, socket; const failures = [];
try {
  const root = resolve('examples/playground');
  const helper = (await build({ entryPoints: [resolve('packages/graphkit/test/whiteboard-sweep.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' })).outputFiles[0].text;
  // The page links /dist/main.css, which comes from demo/main.ts. Everything is built in memory: the runner neither needs nor changes the playground's dist.
  const bundle = await build({ entryPoints: [join(root, 'demo/main.ts'), join(root, 'demo/whiteboard.ts'), join(root, 'demo/geometry-worker.ts')], bundle: true, format: 'esm', outdir: join(root, 'demo/dist'), write: false, logLevel: 'silent', plugins: [{ name: 'graphkit-src', setup(b) { b.onResolve({ filter: /^@beehexa\/graphkit\/theme\.css$/ }, () => ({ path: resolve('packages/graphkit/styles/theme.css') })); b.onResolve({ filter: /^@beehexa\/graphkit(\/whiteboard-geometry-worker)?$/ }, a => ({ path: resolve('packages/graphkit/src', (a.path.slice('@beehexa/graphkit/'.length) || 'index') + '.ts') })); } }] });
  const files = new Map(bundle.outputFiles.map(file => [`/dist/${basename(file.path)}`, file.contents])); files.set('/whiteboard.html', await readFile(join(root, 'demo/whiteboard.html')));
  server = createServer((request, response) => { const content = files.get(request.url); const type = request.url.endsWith('.html') ? 'text/html; charset=utf-8' : request.url.endsWith('.css') ? 'text/css' : 'text/javascript'; response.writeHead(content ? 200 : 404, { 'content-type': type }); response.end(content); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const { port } = server.address();
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const deadline = Date.now() + 15000; let debug; while (!debug && Date.now() < deadline) { try { debug = Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { await new Promise(r => setTimeout(r, 50)); } } assert.ok(debug);
  let target; while (!target && Date.now() < deadline) { target = (await (await fetch(`http://127.0.0.1:${debug}/json/list`)).json()).find(p => p.type === 'page'); if (!target) await new Promise(r => setTimeout(r, 50)); } assert.ok(target);
  socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((res, rej) => { socket.addEventListener('open', res, { once: true }); socket.addEventListener('error', rej, { once: true }); });
  let seq = 0; const call = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; const l = e => { const v = JSON.parse(e.data); if (v.id !== id) return; socket.removeEventListener('message', l); if (v.error || v.result.exceptionDetails) rej(Error(JSON.stringify(v))); else res(v.result); }; socket.addEventListener('message', l); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
  const wait = async (expression, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await evaluate(expression)) return true; await new Promise(r => setTimeout(r, 30)); } return false; };
  const cases = [
    // [name, css for the edge path, dy offset into stroke (local px), sweep span (local px)]
    ['fround pattern butt 2/40, wide sweep', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:2 40', 12, 60],
    ['fround pattern butt 2/12, sweep over 3 dashes', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:2 12', 12, 40],
    ['non-fround pattern 2.1/40.3', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:2.1 40.3', 12, 60],
    ['percent pattern 1%/10%', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:1% 10%', 12, 60],
    ['dashoffset 3px pattern 2/40', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:2 40;stroke-dashoffset:3px', 12, 60],
    // Negative controls: the sweep stays inside one gap, so nothing painted is touched.
    ['gap-only fround 2/40', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:2 40', 12, 10, false],
    ['gap-only non-fround 2.1/40.3', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:2.1 40.3', 12, 10, false],
    ['gap-only percent 1%/10%', 'stroke-width:20px;stroke-linecap:butt;stroke-dasharray:1% 10%', 12, 10, false],
  ];
  for (const [name, css, dy, span, wantHit = true] of cases) {
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/whiteboard.html` });
    assert.ok(await wait("Boolean(document.querySelector('[data-edge-hit=first-next]'))"));
    await evaluate(`window.confirm=()=>true;document.querySelector('#tool').value='erase';document.querySelector('#tool').dispatchEvent(new Event('change'));document.querySelector('.graphkit-canvas').scrollIntoView({block:'center'});document.querySelector('[data-edge-id=first-next]').style.cssText+=${JSON.stringify(';' + css)};`);
    await evaluate(helper);
    const sweep = await evaluate(`window.sweepFixture.find(${dy},${span},${wantHit})`);
    if (!sweep) { failures.push(`${name}: fixture could not place a sweep with endpoints and midpoint in gaps`); continue; }
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...sweep.from });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...sweep.from, button: 'left', buttons: 1, clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...sweep.to, button: 'left', buttons: 1 });
    const previewed = await wait("Boolean(document.querySelector('[data-edge-id=first-next][data-erase-preview]'))", 3000);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...sweep.to, button: 'left', buttons: 0, clickCount: 1 });
    const erased = await wait("!document.querySelector('[data-edge-hit=first-next]')", wantHit ? 3000 : 1500);
    const line = `${name}: preview=${previewed}, erased=${erased}, local=${JSON.stringify(sweep.local)}, brushRadius=${sweep.brushRadius}`;
    console.log(line);
    try { assert.equal(previewed, wantHit, `preview: ${line}`); assert.equal(erased, wantHit, `erase: ${line}`); } catch (e) { failures.push(e.message); }
  }
  assert.deepEqual(failures, [], `Eraser result differs from native painted stroke:\n${failures.join('\n')}`);
  console.log('Whiteboard continuous sweeps passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const ex = new Promise(r => chrome.once('exit', r)); chrome.kill(); await ex; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
