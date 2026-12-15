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
const fractional = process.argv.includes('--fractional');
const bundle = await build({
  entryPoints: [fileURLToPath(new URL('./culling-fit-renderer.browser.fixture.ts', import.meta.url))],
  bundle: true, write: false, format: 'iife',
});
const tokens = await readFile(resolve('node_modules/@beehexa/design-tokens/dist/tokens.css'), 'utf8');
const html = `<!doctype html><html><head><style>${tokens}</style></head><body style="margin:0"><div id="host" style="width:300px;height:200px"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;

const profile = await mkdtemp(join(tmpdir(), 'workflow-culling-fit-'));
const { promise: result, resolve: receive } = Promise.withResolvers();
const server = createServer((request, response) => {
  if (request.method === 'POST' && request.url === '/result') {
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => { body += chunk; });
    request.on('end', () => { response.writeHead(204).end(); receive(body); });
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html' }).end(html);
});
let chrome;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const page = new URL(`http://127.0.0.1:${server.address().port}/`);
  if (fractional) page.searchParams.set('fractional', '');
  if (process.argv.includes('--controlled')) page.searchParams.set('controlled', '');
  chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${profile}`, page.href], { stdio: 'ignore' });
  const exited = new Promise((_, reject) => {
    chrome.once('error', reject);
    chrome.once('exit', (code, signal) => reject(new Error(`Chromium exited before the test completed (${code ?? signal}).`)));
  });
  const timeout = new Promise((_, reject) => AbortSignal.timeout(15000).addEventListener('abort', () => reject(new Error('The Chromium fixture did not report a result.')), { once: true }));
  const geometry = JSON.parse(await Promise.race([result, exited, timeout]));
  assert.equal(geometry.error, undefined);
  assert.ok(geometry.callbackFit, 'Renderer update must call Fit.');
  assert.ok(Math.abs(geometry.callbackFit.width - 700.1875) < 0.001, JSON.stringify(geometry));
  assert.ok(Math.abs(geometry.callbackFit.zoom - 270 / 700.1875) < 0.000001, JSON.stringify(geometry));

} finally {
  if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
    const terminated = new Promise(resolve => chrome.once('exit', resolve));
    chrome.kill();
    await terminated;
  }
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
