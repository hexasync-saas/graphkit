import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import plugin from '../../.yarn/plugins/designer-artifact-manifest.cjs';

const backupName = '.designer-pack-manifest.json';
export async function prepareNpmConsumerManifest(directory, workspaceOwners, userAgent = process.env.npm_config_user_agent ?? '') {
  if (!userAgent.startsWith('npm/')) return;
  const path = join(directory, 'package.json');
  const original = await readFile(path);
  const manifest = JSON.parse(original.toString('utf8'));
  if (!manifest.name?.startsWith('@beehexa/workflow-designer-') || manifest.private) throw new Error(`Unexpected normal pack owner ${manifest.name}`);
  plugin.factory().hooks.beforeWorkspacePacking(undefined, manifest);
  // npm does not apply Yarn's normal workspace-selector serialization.
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const [name, selector] of Object.entries(manifest[field] ?? {})) {
      if (!selector.startsWith('workspace:')) continue;
      const owner = workspaceOwners.get(name);
      if (!owner) throw new Error(`Missing declared workspace ${name} while packing ${manifest.name}`);
      const range = selector.slice('workspace:'.length);
      manifest[field][name] = range === '*' ? owner.manifest.version
        : range === '^' || range === '~' ? `${range}${owner.manifest.version}` : range;
    }
  }
  await writeFile(join(directory, backupName), original, { flag: 'wx' });
  try {
    await writeFile(path, JSON.stringify(manifest, null, 2) + '\n');
  } catch (cause) {
    await writeFile(path, original);
    await unlink(join(directory, backupName));
    throw cause;
  }
  console.log(`[designer-pack-manifest] ${manifest.name}: checkout fields removed from normal npm artifact`);
}

export async function restoreNpmConsumerManifest(directory, { recover = false } = {}) {
  if (!recover && !(process.env.npm_config_user_agent ?? '').startsWith('npm/')) return;
  const backup = join(directory, backupName);
  const original = await readFile(backup);
  await writeFile(join(directory, 'package.json'), original);
  await unlink(backup);
  console.log('[designer-pack-manifest] original checkout manifest restored byte-for-byte');
}
