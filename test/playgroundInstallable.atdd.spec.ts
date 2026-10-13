import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { get } from 'node:http';

const packageRoot = resolve('packages/workflow-designer-playground');
let scratch: string;
let manifest: { bin?: string | Record<string, string> };
let executable: string;
beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'playground-artifact-atdd-'));
  // The real prepack builds this artifact and its prerequisites; do not depend on a previous suite's dist.
  execFileSync('npm', ['pack', '--pack-destination', scratch], { cwd: packageRoot, stdio: 'pipe', maxBuffer: 8 * 1024 * 1024 });
  const archives = (await readdir(scratch)).filter(name => name.endsWith('.tgz'));
  if (archives.length !== 1) throw new Error('npm pack did not produce exactly one playground archive');
  execFileSync('tar', ['-xzf', join(scratch, archives[0]), '-C', scratch]);
  manifest = JSON.parse(await readFile(join(scratch, 'package/package.json'), 'utf8'));
  const bin = typeof manifest.bin === 'string' ? manifest.bin : manifest.bin?.['workflow-designer-playground'];
  if (bin === undefined) throw new Error('Packed playground does not declare its executable');
  executable = join(scratch, 'package', bin);
});
afterAll(async () => { await rm(scratch, { recursive: true, force: true }); });

const launch = async () => {
  const child = spawn(process.execPath, [executable, '--port', '0', '--no-open'], { cwd: scratch, stdio: ['ignore', 'pipe', 'pipe'] });
  const url = await new Promise<string>((resolveUrl, reject) => {
    let output = '', errors = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Executable did not announce its URL')); }, 10000);
    child.stdout.on('data', bytes => {
      output += bytes;
      const matched = output.match(/http:\/\/127\.0\.0\.1:\d+\//u);
      if (matched) { clearTimeout(timer); resolveUrl(matched[0]); }
    });
    child.stderr.on('data', bytes => { errors += bytes; });
    child.once('exit', () => { clearTimeout(timer); reject(new Error(errors)); });
    child.once('error', reject);
  });
  return { child, url };
};

describe('Story 9.11 — externally runnable playground artifact', () => {
  test('serves only shipped assets from outside the checkout and refuses arbitrary paths/methods', async () => {
    const { child, url } = await launch();
    try {
      const html = await fetch(url);
      expect(html.status).toBe(200);
      expect(html.headers.get('content-type')).toContain('text/html');
      const app = await fetch(new URL('/application.js', url));
      expect(app.status).toBe(200);
      expect(app.headers.get('content-type')).toContain('javascript');
      expect((await fetch(new URL('/package.json', url))).status).toBe(404);
      expect((await fetch(new URL('/%2e%2e%2fpackage.json', url))).status).toBe(404);
      expect((await fetch(url, { method: 'POST' })).status).toBe(405);
      // Node fetch normalizes Host; use an actual HTTP request to exercise the hostile authority.
      const hostileStatus = await new Promise<number | undefined>((resolveStatus, reject) => {
        get(url, { headers: { host: 'attacker.example' } }, response => {
          response.resume();
          resolveStatus(response.statusCode);
        }).once('error', reject);
      });
      expect(hostileStatus).toBe(403);
    } finally { child.kill(); await once(child, 'exit'); }
  });

  test.each([['--port', '-1'], ['--port', '65536'], ['--port', 'NaN'], ['--host', '0.0.0.0']])('refuses invalid launch arguments %j', async (...args) => {
    const child = spawn(process.execPath, [executable, ...args], { cwd: scratch, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', bytes => { output += bytes; });
    child.stderr.resume();
    const [code] = await once(child, 'exit');
    expect(code).toBe(1);
    expect(output).not.toContain('http://');
  });
});
