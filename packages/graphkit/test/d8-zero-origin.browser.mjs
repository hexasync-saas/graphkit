// Decision 8 (N1): at rest, a nonzero-origin node under position-dependent host CSS reaches one stable state
// (no frame-to-frame alternation, no ResizeObserver loop error). Managed and controlled. Optional: CONTROLLED=0|1.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH.');
const scenarios = ['at-rest'];
const modes = process.env.CONTROLLED ? [process.env.CONTROLLED === '1'] : [false, true];
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./d8-zero-origin.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><script>${bundle.outputFiles[0].text}</script></body></html>`;

async function runOne(scenario, controlled) {
  const profile = await mkdtemp(join(tmpdir(), 'workflow-origin-rest-'));
  const { promise: result, resolve: receive } = Promise.withResolvers();
  const server = createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/result') { let body = ''; request.setEncoding('utf8'); request.on('data', chunk => { body += chunk; }); request.on('end', () => { response.writeHead(204).end(); receive(body); }); return; }
    response.writeHead(200, { 'content-type': 'text/html' }).end(html);
  });
  let chrome;
  try {
    await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
    const page = new URL(`http://127.0.0.1:${server.address().port}/`);
    if (controlled) page.searchParams.set('controlled', '');
    chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profile}`, page.href], { stdio: 'ignore' });
    const exited = new Promise((_, fail) => { chrome.once('error', fail); chrome.once('exit', (code, signal) => fail(new Error(`Chromium exited early (${code ?? signal}).`))); });
    const timeout = new Promise((_, fail) => AbortSignal.timeout(90000).addEventListener('abort', () => fail(new Error('No fixture result.')), { once: true }));
    return JSON.parse(await Promise.race([result, exited, timeout]));
  } finally {
    if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) { const done = new Promise(ok => chrome.once('exit', ok)); chrome.kill(); await done; }
    server.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

let failures = 0;
for (const controlled of modes) { const rows = await runOne('x', controlled); if (!Array.isArray(rows)) { console.log(JSON.stringify(rows)); failures++; continue; }
  for (const r of rows) { const ok = !r.error && (r.rotated ? r.cSrc < 1.6 && r.cTgt < 1.6 : r.dRender < 0.6 && r.dHandle <= 1.01 && r.dEdgeSrc < 1.6 && r.dEdgeTgt < 1.6); if (!ok) failures++;
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${controlled ? 'ctrl' : 'mgd '} | ${r.name} | model ${r.model} (${r.modelSize}) | rendered ${r.rendered} | dRender ${r.dRender} | handle ${r.handle} d ${r.dHandle} | edge ${r.edge} dSrc ${r.dEdgeSrc} dTgt ${r.dEdgeTgt} cSrc ${r.cSrc} cTgt ${r.cTgt} | ${r.raw}${r.error ? ' | ' + r.error : ''}`); } }
if (failures) process.exitCode = 1;
