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
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./d11-node-overflow.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="stage"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
const profile = await mkdtemp(join(tmpdir(), 'workflow-d11-'));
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
// Expected verdicts: a constrained box with long content overflows; short content fits; an auto box always fits.
// Non-axis-aligned ancestors may honestly report unresolved, never a wrong verdict.
const expected = name => name.startsWith('auto-') || name.endsWith('-short') ? 'fits' : 'overflow';
for (const [name, r] of Object.entries(results)) {
  if (r.error) { check(name, false, r.error); continue; }
  const want = expected(name); const ok = name.includes('rotate') ? (r.last === want || r.last === 'unresolved') && !r.reports.includes(want === 'fits' ? 'overflow' : 'fits') : r.last === want;
  // Documented limit: without ResizeObserver, a host stylesheet change fires no event the canvas can observe (no polling).
  if (name === 'consumer-ellipsis-long') { check(`${name} consumer CSS wins (nowrap)`, r.titleWhiteSpace === 'nowrap', r); check(`${name} -> overflow (truncated text is not fully shown)`, r.last === 'overflow', r); continue; }
  if (name === 'consumer-clip-long') { check(`${name} -> overflow (clipped content is still reported)`, r.last === 'overflow', r); continue; }
  if (name.includes('noobserver')) { console.log(`LIMIT ${name}: ${JSON.stringify(r.reports)} (informational, not asserted)`); continue; }
  check(`${name} -> ${want}`, ok, r);
}
if (failures) { console.log(`${failures} D11 check(s) failed.`); process.exitCode = 1; } else console.log('D11 overflow checks passed.');

