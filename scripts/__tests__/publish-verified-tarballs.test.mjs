import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { integrity } from '../lib/workspaces.mjs';
import { packedManifest, tree } from './helpers.mjs';

const script = fileURLToPath(new URL('../publish-verified-tarballs.mjs', import.meta.url));

/** A stand-in npm: `view` answers from FAKE_NPM_EXISTING, every call is logged. */
const FAKE_NPM = `#!/usr/bin/env node
const { appendFileSync } = require('node:fs');
const args = process.argv.slice(2);
appendFileSync(process.env.FAKE_NPM_LOG, args.join(' ') + '\\n');
if (args[0] === 'view') {
  if ((process.env.FAKE_NPM_EXISTING || '').split(',').includes(args[1])) { console.log(JSON.stringify(args[1].split('@').pop())); process.exit(0); }
  console.error('npm error code E404'); process.exit(1);
}
`;

function release({ licence = 'Licence\n', existing = '' } = {}) {
  const dir = tree({
    'npm.cjs': FAKE_NPM,
    'npm.log': '',
    'src/graphkit/package/package.json': packedManifest('@beehexa/graphkit', '2612.14.1'),
    'src/graphkit/package/LICENSE': licence,
    'src/graphkit.vue/package/package.json': packedManifest('@beehexa/graphkit.vue', '2612.14.1'),
    'src/graphkit.vue/package/LICENSE': licence,
    'out/.keep': '',
  });
  chmodSync(join(dir, 'npm.cjs'), 0o755);
  const payloads = ['graphkit', 'graphkit.vue'].map((short) => {
    const file = `${short}-2612.14.1.tgz`;
    spawnSync('tar', ['-czf', join(dir, 'out', file), '-C', join(dir, 'src', short), 'package']);
    return { name: `@beehexa/${short}`, version: '2612.14.1', file, integrity: integrity(join(dir, 'out', file)) };
  });
  writeFileSync(join(dir, 'out', 'payloads.json'), JSON.stringify(payloads));
  const publish = (...flags) => spawnSync(process.execPath, [script, '--dir', join(dir, 'out'), '--version', '2612.14.1', ...flags], {
    encoding: 'utf8',
    env: { ...process.env, NPM_BIN: join(dir, 'npm.cjs'), FAKE_NPM_LOG: join(dir, 'npm.log'), FAKE_NPM_EXISTING: existing },
  });
  const calls = () => readFileSync(join(dir, 'npm.log'), 'utf8').trim().split('\n').filter(Boolean);
  return { dir, publish, calls };
}

test('a dry run publishes core first, then the binding, each with --dry-run and without provenance', () => {
  const { publish, calls } = release();
  const result = publish('--dry-run');
  assert.equal(result.status, 0, result.stderr);
  const published = calls().filter((call) => call.startsWith('publish'));
  assert.equal(published.length, 2);
  assert.match(published[0], /graphkit-2612\.14\.1\.tgz .*--provenance=false.*--dry-run$/);
  assert.match(published[1], /graphkit\.vue-2612\.14\.1\.tgz .*--dry-run$/);
});

test('a version already on npm is skipped', () => {
  const { publish, calls } = release({ existing: '@beehexa/graphkit@2612.14.1' });
  assert.equal(publish().status, 0);
  assert.deepEqual(calls().filter((call) => call.startsWith('publish')).map((call) => /[^/ ]+\.tgz/.exec(call)[0]), ['graphkit.vue-2612.14.1.tgz']);
});

test('changed bytes are refused before npm is called', () => {
  const { dir, publish, calls } = release();
  appendFileSync(join(dir, 'out', 'graphkit.vue-2612.14.1.tgz'), 'x');
  const result = publish('--dry-run');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not match its verified integrity/);
  assert.deepEqual(calls(), []);
});

test('a draft licence stops a real publish but not a dry run', () => {
  const draft = '====\nDRAFT - AWAITING OWNER APPROVAL\n';
  const real = release({ licence: draft });
  const refused = real.publish();
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /DRAFT banner/);
  assert.equal(real.calls().filter((call) => call.startsWith('publish')).length, 0);
  assert.equal(release({ licence: draft }).publish('--dry-run').status, 0);
});
