import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const chrome = process.env.CHROMIUM_PATH;
if (!chrome) throw new Error('Set CHROMIUM_PATH to an installed Chromium executable.');
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dir = mkdtempSync(join(tmpdir(), 'workflow-shape-zoom-'));
try {
  const bundle = buildSync({ stdin: { contents: `
    import { shapeOutline } from '../../packages/graphkit/src/routing/shapes.ts';
    const path = document.querySelector('path');
    path.setAttribute('d', shapeOutline('diamond', 0, 0, 0.004, 0.004, 0));
    document.body.dataset.width = String(path.getBoundingClientRect().width);
  `, resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'iife', logLevel: 'silent' });
  const file = join(dir, 'fixture.html');
  writeFileSync(file, `<svg width="100" height="100"><g transform="scale(10000)"><path/></g></svg><script>${bundle.outputFiles[0].text}</script>`);
  const dom = execFileSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--dump-dom', pathToFileURL(file).href], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const width = Number(dom.match(/data-width="([^"]+)"/)?.[1]);
  assert.ok(Math.abs(width - 40) < 0.01, `Expected a 40px diamond at zoom 10000, got ${width}`);
  console.log('Shape zoom: 40px outline retained at zoom 10000');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
