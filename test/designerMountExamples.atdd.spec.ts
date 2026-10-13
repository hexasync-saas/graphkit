import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from 'vitest';
import { inspectTarArchive } from '../qa/designer-profile-pipeline/artifacts.mjs';
import { qualifyMountGeometry, qualifyInstalledManifest, qualifyReadmeArchive } from '../scripts/verify-designer-mount-examples.mjs';

const run = promisify(execFile);


test('every installed designer README navigation target is readable inside its own archive', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'designer-mount-readmes-'));
  const failures: string[] = [];
  try {
    for (const directory of (await readdir('packages')).filter(name => name.startsWith('workflow-designer-')).sort()) {
      const manifest = JSON.parse(await readFile(join('packages', directory, 'package.json'), 'utf8'));
      if (manifest.private) continue;
      const packed = await run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', scratch], { cwd: join(process.cwd(), 'packages', directory) });
      const archive = join(scratch, JSON.parse(packed.stdout)[0].filename);
      const files = inspectTarArchive(await readFile(archive)).files.map(file => file.name);
      failures.push(...qualifyReadmeArchive(manifest.name, files));
      if (!files.includes('package/README.md')) continue;
      const { stdout: prose } = await run('tar', ['-xOzf', archive, 'package/README.md']);
      for (const match of prose.matchAll(/\[[^\]]*\]\(([^)]+)\)/gu)) {
        const target = match[1]!.split('#')[0]!;
        if (!target || /^[a-z][a-z0-9+.-]*:/iu.test(target)) continue;
        const resolved = posix.normalize(posix.join('package', target));
        if (!resolved.startsWith('package/') || !files.includes(resolved)) failures.push(`${manifest.name}: unreadable archive navigation ${target}`);
      }
    }
    expect(failures).toEqual([]);
  } finally { await rm(scratch, { recursive: true, force: true }); }
}, 120000);

const restored = () => ({
  width: 1280, height: 900,
  nodes: [
    { label: 'Start', position: 'absolute', x: 230, y: 200, width: 160, height: 80, authoredX: 310, authoredY: 145, paints: ['rgb(34, 197, 94)'] },
    { label: 'Done', position: 'absolute', x: 210, y: 100, width: 160, height: 80, authoredX: 290, authoredY: 45, paints: ['rgb(34, 197, 94)'] },
  ],
});

test('canvas qualification rejects stylesheet-omission geometry even with both labels and green paint', () => {
  const observation = restored();
  observation.nodes[0]!.position = 'static';
  const failures = qualifyMountGeometry('vue', observation);
  expect(failures).toContain('vue: required graph stylesheet missing: native node is static');
});

test('canvas qualification rejects visible but unrestored exported position', () => {
  const observation = restored();
  observation.nodes[0]!.authoredX = 0;
  expect(qualifyMountGeometry('react', observation)).toContain('react: exported Start position was not restored');
});

test('canvas qualification rejects a clipped node rather than trusting label presence', () => {
  const observation = restored();
  observation.nodes[1]!.x = 1250;
  expect(qualifyMountGeometry('vanilla', observation)).toContain('vanilla: node geometry is invisible or clipped');
});

test('installed family rejects wrong identity, wrong-family dependency and workspace residue by offender', () => {
  const expected = '@beehexa/workflow-designer-vue';
  expect(qualifyInstalledManifest(expected, { name: '@beehexa/hexasync-workflow-vue' }, {})).toContain(`${expected}: wrong resolved name @beehexa/hexasync-workflow-vue`);
  expect(qualifyInstalledManifest(expected, { name: expected, dependencies: { '@beehexa/hexasync-workflow-core': '^1.0.0' } }, {})).toContain(`${expected}: wrong-family specifier @beehexa/hexasync-workflow-core`);
  expect(qualifyInstalledManifest(expected, { name: expected, dependencies: { '@beehexa/workflow-designer-core': 'workspace:*' } }, {})).toContain(`${expected}: unresolved specifier @beehexa/workflow-designer-core@workspace:*`);
});

test('installed peer boundaries reject missing and incompatible peers and framework-bearing vanilla', () => {
  const vue = { name: '@beehexa/workflow-designer-vue', peerDependencies: { vue: '^3.5.0' } };
  expect(qualifyInstalledManifest(vue.name, vue, {})).toContain(`${vue.name}: missing peer vue@^3.5.0`);
  expect(qualifyInstalledManifest(vue.name, vue, { vue: '3.4.0' })).toContain(`${vue.name}: incompatible peer vue@3.4.0 requires ^3.5.0`);
  expect(qualifyInstalledManifest(vue.name, vue, { vue: '3.5.0' })).toContain(`${vue.name}: required peer declaration @vue-flow/core@^1.47.0`);
  const vanilla = '@beehexa/workflow-designer-vanilla';
  expect(qualifyInstalledManifest(vanilla, { name: vanilla }, { react: '19.0.0' })).toContain(`${vanilla}: unexpected framework react@19.0.0`);
  expect(qualifyInstalledManifest(vanilla, { name: vanilla, peerDependencies: { vue: '^3.5.0' } }, { vue: '3.5.0' })).toContain(`${vanilla}: must declare no peerDependencies`);
  expect(qualifyInstalledManifest(vanilla, { name: vanilla, peerDependencies: {} }, {})).toContain(`${vanilla}: must declare no peerDependencies`);
});
