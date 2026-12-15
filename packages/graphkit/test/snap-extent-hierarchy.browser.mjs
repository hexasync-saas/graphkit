// F14/F35: alignment snap must not move a rendered node outside its extent, across
// hierarchy and host variations. Runs every scenario managed and controlled; reports all
// results and exits non-zero if any scenario fails. Optional: SCENARIO=<name> CONTROLLED=0|1.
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
const scenarios = process.env.SCENARIO ? [process.env.SCENARIO] : ['base', 'group', 'group-child', 'custom', 'ancestor-translate', 'ancestor-scale', 'mutate', 'zoom233'];
const modes = process.env.CONTROLLED ? [process.env.CONTROLLED === '1'] : [false, true];
const bundle = await build({ entryPoints: [fileURLToPath(new URL('./snap-extent-hierarchy.browser.fixture.ts', import.meta.url))], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:300px;height:200px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;

async function runOne(scenario, controlled) {
  const profile = await mkdtemp(join(tmpdir(), 'workflow-snap-hierarchy-'));
  const { promise: result, resolve: receive } = Promise.withResolvers();
  const server = createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/result') { let body = ''; request.setEncoding('utf8'); request.on('data', chunk => { body += chunk; }); request.on('end', () => { response.writeHead(204).end(); receive(body); }); return; }
    response.writeHead(200, { 'content-type': 'text/html' }).end(html);
  });
  let chrome;
  try {
    await new Promise((ok, fail) => { server.once('error', fail); server.listen(0, '127.0.0.1', ok); });
    const page = new URL(`http://127.0.0.1:${server.address().port}/`);
    page.searchParams.set('scenario', scenario); if (controlled) page.searchParams.set('controlled', '');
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
    assert.equal(g.culled, true, 'step must be culled and restored');
    if (scenario === 'zoom233') assert.equal(g.zoom, 2.33, 'maxZoom 3 must allow zoom 2.33');
    assert.ok(g.renderedRight <= 600 + 0.01, `rendered right ${g.renderedRight} exceeds extent 600`);
    assert.equal(g.previewLeft, 95, 'snap to 99 must be rejected because it widens the node past its extent');
    assert.equal(g.guideX, null, 'no guide for a rejected snap');
    assert.equal(g.proposal, 95, 'committed/proposed position must equal the preview');
    assert.equal(g.graphPosition, controlled ? 0 : 95);
    if (scenario === 'group-child') assert.ok(Math.abs(g.kidLeft - (g.renderedLeft + 20)) < 0.01, 'child must move with its dragged parent');
    console.log(`PASS ${label}`);
  } catch (error) {
    failures++;
    console.log(`FAIL ${label}: ${error.message}\n  ${JSON.stringify(g)}`);
  }
}
if (failures) { console.log(`${failures} snap-extent hierarchy case(s) failed.`); process.exitCode = 1; } else console.log('Snap-extent hierarchy passed.');
