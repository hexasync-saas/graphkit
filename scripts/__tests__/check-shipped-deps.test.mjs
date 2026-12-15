import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { dependencyClosure, evaluateTrivyReport, synthesizeLockfile } from '../check-shipped-deps.mjs';
import { tree } from './helpers.mjs';

const pkg = (name, version, extra = {}) => ({ name, version, ...extra });

function fixture() {
  return tree({
    'node_modules/a/package.json': pkg('a', '1.0.0', { dependencies: { b: '^2.0.0' } }),
    'node_modules/b/package.json': pkg('b', '1.0.0'),
    'node_modules/a/node_modules/b/package.json': pkg('b', '2.0.0'),
    'node_modules/vue/package.json': pkg('vue', '3.5.0'),
    'node_modules/tooling/package.json': pkg('tooling', '9.9.9'),
  });
}

test('the closure follows installed resolution, nested versions included, and skips first-party packages', () => {
  const root = fixture();
  const roots = [
    { manifest: pkg('@beehexa/graphkit', '1.0.0', { dependencies: { a: '^1', b: '^1' } }), fromDir: join(root, 'packages/graphkit') },
    { manifest: pkg('@beehexa/graphkit.vue', '1.0.0', { peerDependencies: { '@beehexa/graphkit': '^1', vue: '^3', react: '*' }, peerDependenciesMeta: { react: { optional: true } } }), fromDir: join(root, 'packages/graphkit.vue') },
  ];
  const { packages, missing, skipped } = dependencyClosure(roots, new Set(['@beehexa/graphkit', '@beehexa/graphkit.vue']));
  assert.deepEqual([...packages.values()].map(({ name, version }) => `${name}@${version}`).sort(), ['a@1.0.0', 'b@1.0.0', 'b@2.0.0', 'vue@3.5.0']);
  assert.deepEqual(missing, []);
  assert.deepEqual(skipped, ['react (required by @beehexa/graphkit.vue)']);

  const lock = synthesizeLockfile(packages, root);
  assert.deepEqual(Object.keys(lock.packages).sort(), ['', 'node_modules/a', 'node_modules/a/node_modules/b', 'node_modules/b', 'node_modules/vue']);
  assert.equal(lock.packages['node_modules/a/node_modules/b'].version, '2.0.0');
});

test('a required dependency that is not installed makes the closure incomplete', () => {
  const root = fixture();
  const { missing } = dependencyClosure([{ manifest: pkg('@beehexa/graphkit', '1.0.0', { dependencies: { gone: '^1' } }), fromDir: root }], new Set());
  assert.deepEqual(missing, ['gone (required by @beehexa/graphkit)']);
});

test('the gate fails on a fixed HIGH or CRITICAL advisory and on a package Trivy did not read', () => {
  const closure = new Map([['x', { name: 'a', version: '1.0.0' }], ['y', { name: 'b', version: '2.0.0' }]]);
  const report = {
    Results: [{
      Packages: [{ Name: 'a', Version: '1.0.0' }],
      Vulnerabilities: [
        { PkgName: 'a', InstalledVersion: '1.0.0', VulnerabilityID: 'CVE-1', Severity: 'HIGH', FixedVersion: '1.0.1' },
        { PkgName: 'a', InstalledVersion: '1.0.0', VulnerabilityID: 'CVE-2', Severity: 'CRITICAL', FixedVersion: '' },
        { PkgName: 'a', InstalledVersion: '1.0.0', VulnerabilityID: 'CVE-3', Severity: 'MEDIUM', FixedVersion: '1.0.1' },
      ],
    }],
  };
  const { findings, unread } = evaluateTrivyReport(report, closure);
  assert.deepEqual(findings, ['a@1.0.0: CVE-1 HIGH, fixed in 1.0.1']);
  assert.deepEqual(unread, ['b@2.0.0']);
});
