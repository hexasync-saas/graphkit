import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findForbiddenProtocols } from '../check-dependency-protocols.mjs';
import { tree } from './helpers.mjs';

const root = (extra = {}) => ({
  'package.json': { name: 'r', private: true, workspaces: ['packages/*'] },
  'packages/core/package.json': { name: '@beehexa/graphkit', dependencies: { 'd3-interpolate': '^3.0.1' } },
  'packages/vue/package.json': { name: '@beehexa/graphkit.vue', peerDependencies: { '@beehexa/graphkit': 'workspace:^' } },
  'yarn.lock': '"d3-interpolate@npm:^3.0.1":\n  version: 3.0.1\n',
  ...extra,
});

test('registry, workspace: and in-repository file: tarballs pass', () => {
  const dir = tree(root({ 'packages/x/package.json': { name: 'x', private: true, devDependencies: { v: 'file:./vendor/v.tgz' } } }));
  assert.deepEqual(findForbiddenProtocols(dir).problems, []);
});

test('portal:, link: and file:../ are each reported where they are declared', () => {
  const dir = tree(root({
    'packages/core/package.json': { name: '@beehexa/graphkit', dependencies: { a: 'portal:../../a' } },
    'packages/vue/package.json': { name: '@beehexa/graphkit.vue', devDependencies: { b: 'link:../b' } },
    'packages/x/package.json': { name: 'x', private: true, resolutions: { c: 'file:../c' } },
    'yarn.lock': '"d@file:../d::locator=r%40workspace%3A.":\n  version: 0.0.0\n',
  }));
  const { problems } = findForbiddenProtocols(dir);
  assert.equal(problems.length, 4, problems.join('\n'));
  for (const expected of [/^yarn\.lock:1: "d@file:\.\.\/d/, /^packages\/core\/package\.json: dependencies\.a = "portal:/, /^packages\/vue\/package\.json: devDependencies\.b = "link:/, /^packages\/x\/package\.json: resolutions\.c = "file:\.\.\/c"/]) {
    assert.ok(problems.some((problem) => expected.test(problem)), `${expected} in\n${problems.join('\n')}`);
  }
});
