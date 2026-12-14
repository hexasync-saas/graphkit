// F38 / decision 6: eraser sweeps that cross ONLY the painted default arrowhead (16px token, userSpaceOnUse,
// viewBox -0.5 -0.5 11 11) of the playground's first-next edge, plus near-miss negative controls and a 24px token case.
// The playground is bundled against vanilla src (not a possibly stale dist) so the current default marker is exercised.
// Anti-vacuity: every positive sweep is replayed with marker-end removed and must then NOT erase.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw Error('Set CHROMIUM_PATH.');
const profile = await mkdtemp(join(tmpdir(), 'whiteboard-sweep-marker-')); let server, chrome, socket; const failures = [];
try {
  const root = resolve('examples/playground');
  const helper = (await build({ entryPoints: [resolve('packages/graphkit/test/whiteboard-sweep-marker.browser.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' })).outputFiles[0].text;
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
  const nodes = "document.querySelectorAll('[data-node-id]').length";
  const run = async (name, token, kind, wantHit, headless = false) => {
    await call('Page.navigate', { url: `http://127.0.0.1:${port}/whiteboard.html` });
    assert.ok(await wait("Boolean(document.querySelector('[data-edge-hit=first-next]'))"));
    await evaluate(`window.confirm=()=>true;document.querySelector('#tool').value='erase';document.querySelector('#tool').dispatchEvent(new Event('change'));document.querySelector('.graphkit-canvas').scrollIntoView({block:'center'});`);
    if (token) { await evaluate(`document.querySelector('.graphkit-canvas').style.setProperty('--bh-flow-edge-marker', ${JSON.stringify(token)})`); }
    await evaluate(helper);
    const want = token ? parseFloat(token) : 16;
    assert.ok(await wait(`window.sweepMarkerFixture.frame().size === ${want}`, 3000), `${name}: marker did not size to ${want}`);
    const frame = await evaluate('window.sweepMarkerFixture.frame()');
    const sweep = await evaluate(`window.sweepMarkerFixture.find(${JSON.stringify(kind)},${wantHit})`);
    if (!sweep) { failures.push(`${name}: fixture could not place a sweep`); return; }
    if (headless) await evaluate("document.querySelector('[data-edge-id=first-next]').removeAttribute('marker-end')");
    const before = await evaluate(nodes);
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...sweep.from });
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...sweep.from, button: 'left', buttons: 1, clickCount: 1 });
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...sweep.to, button: 'left', buttons: 1 });
    const previewed = await wait("Boolean(document.querySelector('[data-edge-id=first-next][data-erase-preview]'))", 3000);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...sweep.to, button: 'left', buttons: 0, clickCount: 1 });
    const expect = wantHit && !headless;
    const erased = await wait("!document.querySelector('[data-edge-hit=first-next]')", expect ? 3000 : 1500);
    const after = await evaluate(nodes);
    const line = `${name}: expect=${expect}, preview=${previewed}, erased=${erased}, nodes ${before}->${after}, frame=${JSON.stringify(frame)}, sweep=${JSON.stringify({ along: sweep.along, off: sweep.off, r: sweep.brushRadius, from: sweep.from, to: sweep.to })}`;
    console.log(line);
    try { assert.equal(after, before, `node erased (would invalidate edge verdict): ${line}`); assert.equal(previewed, expect, `preview: ${line}`); assert.equal(erased, expect, `erase: ${line}`); } catch (e) { failures.push(e.message); }
  };
  await run('SANITY shaft crossing', '', 'shaft', true);
  for (const token of ['', '24px']) for (const kind of ['perp+', 'perp-', 'parallel+']) {
    const label = `${token || '16px default'} ${kind}`;
    await run(`HIT ${label}`, token, kind, true);
    await run(`HEAD REMOVED control ${label}`, token, kind, true, true);
    await run(`NEAR-MISS ${label}`, token, kind, false);
  }
  assert.deepEqual(failures, [], `Eraser result differs from native painted default arrowhead:\n${failures.join('\n')}`);
  console.log('Whiteboard default-arrowhead sweeps passed.');
} finally { socket?.close(); if (chrome && chrome.exitCode === null) { const ex = new Promise(r => chrome.once('exit', r)); chrome.kill(); await ex; } server?.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 }); }
