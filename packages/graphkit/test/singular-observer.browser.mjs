// F4 (round 3): singular host transform during a started connection: observer converters throw RangeError on refresh;
// gesture, scroll and viewport paths do not throw.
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
const scenarios = ['singular'];
const modes = [false];
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./singular-observer.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:300px;height:200px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;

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
    const timeout = new Promise((_, fail) => AbortSignal.timeout(15000).addEventListener('abort', () => fail(new Error('No fixture result.')), { once: true }));
    return JSON.parse(await Promise.race([result, exited, timeout]));
  } finally {
    if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) { const done = new Promise(ok => chrome.once('exit', ok)); chrome.kill(); await done; }
    server.close(); await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

let failures = 0;
for (const scenario of scenarios) for (const controlled of modes) {
  const label = `${scenario} ${controlled ? 'controlled' : 'managed'}`;
  let g;
  try {
    g = await runOne(scenario, controlled);
    assert.equal(g.error, undefined);
    // Settled: the last half of the samples is a single state, and no ResizeObserver loop error was reported.
    console.log(JSON.stringify(g));
    assert.equal(g.started, true);
    const message = 'RangeError: Screen position cannot be mapped through a non-invertible host transform.';
    assert.equal(g.position.error, message);
    assert.equal(g.refresh.error, message, 'connection observer refresh reports the singular transform');
    assert.equal(g.refreshGeometry.error, message, 'geometry observer refresh reports the singular transform');
    for (const key of ['gesture', 'scroll', 'viewport']) { assert.equal(g[key].error, undefined, `${key} must not throw`); assert.deepEqual(g[key].uncaught, [], `${key}: no uncaught error`); assert.equal(g[key].value.started, true, `${key}: connection stays in progress`); }
    assert.deepEqual(g.uncaught, [], 'no uncaught error');
    console.log(`PASS ${label}`);
  } catch (error) {
    failures++;
    console.log(`FAIL ${label}: ${error.message}\n  ${JSON.stringify(g)}`);
  }
}
if (failures) { console.log(`${failures} singular observer case(s) failed.`); process.exitCode = 1; } else console.log('Singular observer passed.');
