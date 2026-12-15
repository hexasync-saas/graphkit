import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const chromium = process.env.CHROMIUM_PATH;
if (!chromium) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const dir = await mkdtemp(join(tmpdir(), 'workflow-internal-node-'));
try {
  const bundle = await build({ entryPoints: [resolve('examples/playground/test/internal-node-reentrant.fixture.ts')], bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const html = join(dir, 'fixture.html');
  await writeFile(html, `<!doctype html><html><body><script>${bundle.outputFiles[0].text}</script></body></html>`);
  const output = await new Promise((resolveOutput, reject) => {
    const child = spawn(chromium, ['--headless=new', '--no-sandbox', '--disable-gpu', '--dump-dom', pathToFileURL(html).href], { stdio: ['ignore', 'pipe', 'ignore'] });
    let text = ''; child.stdout.setEncoding('utf8'); child.stdout.on('data', chunk => { text += chunk; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Chromium internal node fixture timed out.')); }, 15000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => { clearTimeout(timer); if (code === 0) resolveOutput(text); else reject(new Error(`Chromium exited with ${code}.`)); });
  });
  const match = /<body>([\s\S]*?)<\/body>/.exec(output);
  assert.ok(match, 'Fixture output is missing.');
  const values = JSON.parse(match[1]);
  const expected = { during: { node: { x: 300, y: 10 }, absolute: { x: 300, y: 10 } }, after: { node: { x: 900, y: 50 }, absolute: { x: 900, y: 50 } } };
  assert.deepEqual(values, { uncontrolled: expected, controlled: expected });
  console.log('Chromium internal node geometry stays coherent during reentrant updates.');
} finally { await rm(dir, { recursive: true, force: true }); }
