// D9 extra runner (Story 6.3 F14): connection auto-pan, group header offset and overflow:auto card
// gestures under host ancestor transforms. Exits non-zero on any failure. Optional SCENARIO=<name>.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH.');
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./d9-ancestor-transform-extra.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="stage"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
const profile = await mkdtemp(join(tmpdir(), 'workflow-d9x-'));
const { promise: result, resolve: receive } = Promise.withResolvers();
const server = createServer((request, response) => {
  if (request.method === 'POST') { let body = ''; request.setEncoding('utf8'); request.on('data', c => { body += c; }); request.on('end', () => { response.writeHead(204).end(); receive(body); }); return; }
  response.writeHead(200, { 'content-type': 'text/html' }).end(html);
});
let chrome; let results;
try {
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
  const page = new URL(`http://127.0.0.1:${server.address().port}/`); if (process.env.SCENARIO) page.searchParams.set('scenario', process.env.SCENARIO);
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=1600,1400', `--user-data-dir=${profile}`, page.href], { stdio: 'ignore' });
  const exited = new Promise((_, fail) => { chrome.once('error', fail); chrome.once('exit', (code, signal) => fail(new Error(`Chromium exited early (${code ?? signal}).`))); });
  const timeout = new Promise((_, fail) => AbortSignal.timeout(60000).addEventListener('abort', () => fail(new Error('No fixture result.')), { once: true }));
  results = JSON.parse(await Promise.race([result, exited, timeout]));
} finally {
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) { const done = new Promise(ok => chrome.once('exit', ok)); chrome.kill(); await done; }
  server.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
// Each check is in screen px. `sanity-*` checks prove the assertion detects a broken mapping: they
// recompute the same quantity through the old `client - rect.left` / `÷ zoom` path and must FAIL the
// tolerance under every non-identity transform (they are expected to exceed it, so pass = exceeded).
const tolerance = 0.5; let failures = 0;
const check = (label, ok, detail) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: ${JSON.stringify(detail)}`); };
for (const [name, r] of Object.entries(results)) {
  if (r.error) { check(`${name} fixture`, false, r.error); continue; }
  const id = name === 'none';
  // (a) connection auto-pan
  check(`${name} a autopan-moved`, r.a.moved, r.a.delta);
  check(`${name} a autopan-screen-direction`, r.a.direction > 0.9, r.a.direction);
  check(`${name} a line-end-under-pointer`, r.a.lineEnd !== null && r.a.lineEnd <= tolerance, r.a.lineEnd);
  if (!id) check(`${name} a sanity-old-path-detects`, r.a.oldLineEnd > tolerance, r.a.oldLineEnd);
  // (b) group header / toggle vs frame, compared with the no-transform reference
  const ref = results.none?.b;
  for (const k of ['header', 'toggle']) {
    const d = ref && r.b[k] && ref[k] ? Math.hypot(r.b[k].x - ref[k].x, r.b[k].y - ref[k].y) * r.scale : null;
    check(`${name} b ${k}-offset`, d !== null && d <= tolerance, { d, got: r.b[k], ref: ref?.[k] });
    if (!id) { const o = ref && r.b.old[k] ? Math.hypot(r.b.old[k].x - ref.old[k].x, r.b.old[k].y - ref.old[k].y) * r.scale : 0; check(`${name} b sanity-old-path-detects-${k}`, o > tolerance, o); }
  }
  // (c) gestures in an overflow:auto card
  check(`${name} c card-scrolled`, r.c.scrolled > 0, r.c.scrolled);
  for (const k of ['drag', 'pan', 'connect']) check(`${name} c ${k}`, typeof r.c[k] === 'number' && r.c[k] <= tolerance, r.c[k]);
  check(`${name} c wheel-in-card-not-pane`, r.c.wheelCardViewportSame && !r.c.wheelCardPrevented, r.c);
  check(`${name} c wheel-on-pane-control`, r.c.wheelPaneChanged, r.c.wheelPaneChanged);
  if (!id) check(`${name} c sanity-old-path-detects`, r.c.oldDrag > tolerance, r.c.oldDrag);
}
if (failures) { console.log(`${failures} D9-extra check(s) failed.`); process.exitCode = 1; } else console.log('D9 extra checks passed.');
