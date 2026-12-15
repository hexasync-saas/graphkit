import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectPackage, literalFileEntries, stylesheetEntrypoints } from '../check-package-payloads.mjs';
import { packedManifest, tree } from './helpers.mjs';

const files = { LICENSE: 'Licence text\n', 'README.md': '# readme\n', 'dist/index.js': '', 'dist/index.d.ts': '' };
const siblings = new Map([['@beehexa/graphkit', '2612.14.1']]);

test('a complete binding that names the packed core passes', () => {
  const dir = tree({ ...files, 'package.json': packedManifest('@beehexa/graphkit.vue', '2612.14.1', { peerDependencies: { '@beehexa/graphkit': '^2612.14.1', vue: '^3.5.0' } }) });
  const result = inspectPackage(dir, { siblings, version: '2612.14.1' });
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.warnings, []);
});

test('each broken payload rule is reported', () => {
  const manifest = packedManifest('@beehexa/graphkit.react', '2612.14.1', {
    repository: { type: 'git', url: 'git+https://github.com/x/graphkit.git' },
    publishConfig: { access: 'public' },
    exports: { '.': './dist/index.js', './theme.css': './dist/theme.css' },
    peerDependencies: { '@beehexa/graphkit': '^2612.1.1', react: 'workspace:*' },
    scripts: { build: 'tsc' },
  });
  const dir = tree({ 'README.md': '# readme\n', 'dist/index.js': '', 'dist/index.d.ts': '', 'package.json': manifest });
  const problems = inspectPackage(dir, { siblings, version: '2612.14.2' }).problems.join('\n');
  for (const expected of [/LICENSE is missing/, /repository\.url/, /provenance must be false/, /version is 2612\.14\.1, the release is 2612\.14\.2/, /"scripts"/, /\.\/dist\/theme\.css is declared but not in the tarball/, /does not name the packed @beehexa\/graphkit@2612\.14\.1/, /react = "workspace:\*" cannot be installed/]) {
    assert.match(problems, expected);
  }
});

test('a packed manifest that depends on @vue-flow/*, @xyflow/* or elkjs fails (AD-3)', () => {
  const manifest = packedManifest('@beehexa/graphkit.vue', '2612.14.1', {
    dependencies: { '@vue-flow/core': '^1.41.0', elkjs: '^0.9.0' },
    peerDependencies: { '@beehexa/graphkit': '^2612.14.1', '@xyflow/react': '^12.0.0' },
    optionalDependencies: { '@vue-flow/background': '^1.3.0' },
  });
  const problems = inspectPackage(tree({ ...files, 'package.json': manifest }), { siblings, version: '2612.14.1' }).problems;
  assert.deepEqual(problems.filter((problem) => /AD-3/.test(problem)).map((problem) => problem.split(' ')[0]).sort(), ['dependencies.@vue-flow/core', 'dependencies.elkjs', 'optionalDependencies.@vue-flow/background', 'peerDependencies.@xyflow/react']);
  assert.equal(problems.length, 4);
});

test('a name that only resembles a forbidden engine passes', () => {
  const manifest = packedManifest('@beehexa/graphkit', '2612.14.1', { dependencies: { 'elkjs-extra': '^1.0.0', '@vue-flowchart/x': '^1.0.0' } });
  assert.deepEqual(inspectPackage(tree({ ...files, 'package.json': manifest }), { siblings, version: '2612.14.1' }).problems, []);
});

test('a draft licence is a warning here, not a payload failure', () => {
  const dir = tree({ ...files, LICENSE: '=====\nDRAFT - AWAITING OWNER APPROVAL\n', 'package.json': packedManifest('@beehexa/graphkit', '2612.14.1') });
  const result = inspectPackage(join(dir), { siblings, version: '2612.14.1' });
  assert.deepEqual(result.problems, []);
  assert.match(result.warnings.join(), /DRAFT/);
});

test('stylesheet subpaths are the attw exclusions', () => {
  assert.deepEqual(stylesheetEntrypoints({ exports: { '.': {}, './theme.css': './dist/theme.css', './package.json': './package.json' } }), ['./theme.css']);
});

test('a literal files entry missing from the tarball is reported; present files and folders pass', () => {
  const manifest = packedManifest('@beehexa/graphkit', '2612.14.1', { files: ['dist', 'LICENSE', 'README.md', 'MIGRATION.md', 'docs/', 'dist/*.css'] });
  const missing = inspectPackage(tree({ ...files, 'package.json': manifest }), { siblings, version: '2612.14.1' }).problems;
  assert.deepEqual(missing, ['files entry MIGRATION.md is not in the tarball.', 'files entry docs is not in the tarball.']);
  const present = inspectPackage(tree({ ...files, 'MIGRATION.md': '# migration\n', 'docs/README.md': '# docs\n', 'package.json': manifest }), { siblings, version: '2612.14.1' }).problems;
  assert.deepEqual(present, []);
  assert.deepEqual(literalFileEntries(manifest), ['dist', 'LICENSE', 'README.md', 'MIGRATION.md', 'docs']);
});
