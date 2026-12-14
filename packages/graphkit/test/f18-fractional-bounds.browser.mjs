// F18 runner: overflow bounds are the unrounded layout box (Chromium layout units), at any zoom.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH.');
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./f18-fractional-bounds.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="stage"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
const profile = await mkdtemp(join(tmpdir(), 'workflow-f18-'));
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
let failures = 0;
const check = (label, ok, detail) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : `: ${JSON.stringify(detail)}`}`); };
const cornerWant = { round: 'fits', bevel: 'fits', 'superellipse(0.5)': 'fits', notch: 'overflow', scoop: 'overflow' };
for (const r of results.filter(r => r.k !== undefined)) check(`radius overlap ${r.shape} k=${r.k} -> ${r.truth}`, !r.error && r.last === r.truth, r);
for (const r of results.filter(r => r.shape && r.k === undefined)) check(`corner-shape ${r.shape} -> ${cornerWant[r.shape]}`, !r.error && r.last === cornerWant[r.shape], r);
for (const r of results.filter(r => !r.shape)) {
  const label = `zoom ${r.zoom} ${r.sizing}`;
  if (r.error || !r.last?.bounds) { check(label, false, r); continue; }
  const { bounds } = r.last;
  check(`${label} width is the rendered layout width`, Math.abs(bounds.width - r.rendered.width) < 1e-3, r);
  check(`${label} height is the rendered layout height`, Math.abs(bounds.height - r.rendered.height) < 1e-3, r);
  check(`${label} short content fits`, r.last.status === 'fits', r);
}
if (failures) { console.error(`${failures} F18 fractional-bounds check(s) failed.`); process.exit(1); }
console.log('F18 fractional bounds passed.');
