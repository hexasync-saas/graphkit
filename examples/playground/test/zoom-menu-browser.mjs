import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'esbuild';

const executable = process.env.CHROMIUM_PATH;
if (!executable) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const directory = await mkdtemp(join(tmpdir(), 'workflow-zoom-menu-'));
try {
  const fixture = join(dirname(fileURLToPath(import.meta.url)), 'zoom-menu-browser-fixture.ts');
  await build({ entryPoints: [fixture], outfile: join(directory, 'fixture.js'), bundle: true, format: 'iife', platform: 'browser', logLevel: 'silent' });
  const page = join(directory, 'index.html'); await writeFile(page, '<!doctype html><html><body><pre></pre><script src="fixture.js"></script></body></html>');
  const { stdout } = await promisify(execFile)(executable, ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--allow-file-access-from-files', '--window-size=800,600', `--user-data-dir=${join(directory, 'userDataDir')}`, '--dump-dom', pathToFileURL(page).href], { maxBuffer: 2_000_000 });
  const text = /<pre>(.*?)<\/pre>/s.exec(stdout)?.[1]; if (!text) throw new Error('Zoom placement fixture did not report results.');
  const results = JSON.parse(text);
  for (const result of results) { assert.equal(result.nativeOpen, !result.fallback); assert.equal(result.open, true); assert.equal(result.inViewport, true); assert.equal(result.avoidsControls, true); assert.equal(result.color, 'rgb(11, 22, 33)'); assert.equal(result.focusedItem, true); assert.equal(result.focusAfterEscape, true); assert.equal(result.closedOutside, true); assert.equal(result.cleaned, true); }
} finally { await rm(directory, { recursive: true, force: true }); }
