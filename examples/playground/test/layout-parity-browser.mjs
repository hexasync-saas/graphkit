import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const executable = process.env.CHROMIUM_PATH; if (!executable) throw new Error('Set CHROMIUM_PATH.');
const directory = await mkdtemp(join(tmpdir(), 'workflow-layout-parity-'));
try {
  await build({ entryPoints: ['examples/playground/test/layout-parity-browser-fixture.ts'], bundle: true, platform: 'browser', format: 'iife', outfile: join(directory, 'app.js') });
  await writeFile(join(directory, 'index.html'), '<!doctype html><div id="host" style="width:800px;height:600px"></div><pre id="result">PENDING</pre><script src="app.js"></script>');
  const chrome = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--virtual-time-budget=15000', '--dump-dom', `file://${directory}/index.html`], { stdio: ['ignore', 'pipe', 'ignore'] });
  let output = ''; chrome.stdout.setEncoding('utf8'); chrome.stdout.on('data', chunk => { output += chunk; });
  const code = await new Promise((resolve, reject) => { chrome.on('error', reject); chrome.on('close', resolve); });
  const result = output.match(/<pre id="result">([^<]*)<\/pre>/)?.[1];
  if (code !== 0 || !result?.startsWith('PASS:')) throw new Error(`Chromium layout fixture failed (${code}): ${result ?? output}`);
  console.log(result);
} finally { await rm(directory, { recursive: true, force: true }); }
