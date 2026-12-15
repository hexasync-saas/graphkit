import { chromium, expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { repo } from './paths';

// The playground's Chromium regressions drive the browser over the DevTools protocol themselves.
// Each runs as one test here, against the Chromium this suite uses.
const RUNNERS = ['png-browser', 'find-browser', 'connection-geometry-browser'];

// A runner that outlives its test (a timeout) is stopped with its Chromium: it leads its own process group.
let running: ChildProcess | undefined;
test.afterEach(() => {
  if (running?.pid && running.exitCode === null && running.signalCode === null) process.kill(-running.pid, 'SIGKILL');
  running = undefined;
});

for (const name of RUNNERS) {
  test(`playground ${name} regression`, async () => {
    test.slow();
    const executable = process.env.CHROMIUM_PATH || chromium.executablePath();
    const child = running = spawn(process.execPath, [`examples/playground/test/${name}.mjs`], { cwd: repo, detached: true, env: { ...process.env, CHROMIUM_PATH: executable } });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const code = await new Promise<number | null>(resolve => child.on('close', resolve));
    test.info().annotations.push({ type: 'output', description: output.trim().split('\n').slice(-3).join('\n') });
    expect(code, output).toBe(0);
  });
}
