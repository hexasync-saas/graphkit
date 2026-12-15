import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { stampReleaseVersion } from '../stamp-release-version.mjs';
import { tree } from './helpers.mjs';

const version = (dir, path) => JSON.parse(readFileSync(join(dir, path), 'utf8')).version;

test('stamps the core and every present binding, and leaves private workspaces alone', () => {
  const dir = tree({
    'package.json': { name: 'r', private: true, workspaces: ['packages/*', 'examples/*'] },
    'packages/graphkit/package.json': { name: '@beehexa/graphkit', version: '0.0.0' },
    'packages/graphkit.vue/package.json': { name: '@beehexa/graphkit.vue', version: '0.0.0', peerDependencies: { '@beehexa/graphkit': 'workspace:^' } },
    'examples/vue/package.json': { name: 'example-vue', private: true, version: '1.0.0' },
  });
  assert.deepEqual(stampReleaseVersion(dir, '2612.04.1'), { version: '2612.4.1', stamped: ['@beehexa/graphkit', '@beehexa/graphkit.vue'] });
  assert.equal(version(dir, 'packages/graphkit/package.json'), '2612.4.1');
  assert.equal(version(dir, 'packages/graphkit.vue/package.json'), '2612.4.1');
  assert.equal(version(dir, 'examples/vue/package.json'), '1.0.0');
});

test('a binding that names the core with a literal range is refused and nothing is written', () => {
  const dir = tree({
    'package.json': { name: 'r', private: true, workspaces: ['packages/*'] },
    'packages/graphkit/package.json': { name: '@beehexa/graphkit', version: '0.0.0' },
    'packages/graphkit.react/package.json': { name: '@beehexa/graphkit.react', version: '0.0.0', peerDependencies: { '@beehexa/graphkit': '^2612.1.1' } },
  });
  assert.throws(() => stampReleaseVersion(dir, '2612.14.1'), /must use the workspace: protocol/);
  assert.equal(version(dir, 'packages/graphkit/package.json'), '0.0.0');
});

test('a public workspace outside the release list is refused', () => {
  const dir = tree({
    'package.json': { name: 'r', private: true, workspaces: ['packages/*', 'examples/*'] },
    'packages/graphkit/package.json': { name: '@beehexa/graphkit', version: '0.0.0' },
    'examples/vanilla/package.json': { name: 'example-vanilla', version: '0.0.0' },
  });
  assert.throws(() => stampReleaseVersion(dir, '2612.14.1'), /is not private/);
});
