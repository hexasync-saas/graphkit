// D9 runner: pointer -> flow mapping under host ancestor transforms. Reports every
// scenario and gesture; exits non-zero on any failure. Optional SCENARIO=<name>.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH.');
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./d9-ancestor-transform.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="stage"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
const profile = await mkdtemp(join(tmpdir(), 'workflow-d9-'));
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
const tolerance = 0.5; let failures = 0;
const check = (label, ok, detail) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : `: ${JSON.stringify(detail)}`}`); };
for (const [name, r] of Object.entries(results)) {
  if (r.error) { check(`${name} fixture`, false, r.error); continue; }
  if (r.singular) { check(`${name} no-NaN`, r.singular.noNaN && !r.singular.thrown, r.singular); check(`${name} inputs-ignored`, r.singular.ignored, r.singular); continue; }
  for (const key of ['screenToFlow', 'dragPreview', 'dragCommit', 'pan', 'wheel']) check(`${name} ${key}`, r[key] <= tolerance, r[key]);
  check(`${name} wheel-zoom-changed`, r.wheelZoomChanged, r.wheelZoomChanged);
  check(`${name} connect-line-end`, r.connectLineEnd !== null && r.connectLineEnd <= tolerance, r.connectLineEnd);
  check(`${name} connect-target`, r.connectTarget === 'b', r.connectTarget);
  check(`${name} selection`, r.selection === 'a', r.selection);
  { const ref = results.none?.minimap; check(`${name} minimap`, !!ref && typeof r.minimap === 'object' && Math.hypot(r.minimap.x - ref.x, r.minimap.y - ref.y) * 1.5 <= tolerance, { got: r.minimap, ref }); }
  check(`${name} selection-gap`, r.selectionGap === '', r.selectionGap);
  for (const key of ['resize', 'controlPoint', 'dblclick']) check(`${name} ${key}`, typeof r[key] === 'number' && r[key] <= tolerance, r[key]);
  check(`${name} dblclick-zoom-changed`, r.dblclickZoomChanged, r.dblclickZoomChanged);
  check(`${name} radius-flow-near`, r.radiusNear === 'b', r.radiusNear);
  check(`${name} radius-flow-far`, r.radiusFar === null, r.radiusFar);
  { const ref = results.none?.minimapVueFlow; check(`${name} minimap-vue-flow-drag`, !!ref && typeof r.minimapVueFlow === 'object' && Math.hypot(r.minimapVueFlow.x - ref.x, r.minimapVueFlow.y - ref.y) <= tolerance && Math.hypot(ref.x, ref.y) > 1, { got: r.minimapVueFlow, ref }); }
}
if (failures) { console.log(`${failures} D9 check(s) failed.`); process.exitCode = 1; } else console.log('D9 ancestor transform checks passed.');
