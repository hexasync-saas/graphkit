import { builtinModules } from 'node:module';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rollup } from 'rollup';
import { dts } from 'rollup-plugin-dts';

/** Standalone executable packages still expose library APIs: their declarations must not require unpublished siblings. */
export async function bundleStandaloneDeclarations(packageRoot) {
  const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  const peers = Object.keys(manifest.peerDependencies ?? {}).map(name => ({ name, prefix: `${name}/` }));
  const targets = [...new Set(Object.values(manifest.exports ?? {}).flatMap(value =>
    value !== null && typeof value === 'object' && typeof value.types === 'string' ? [value.types] : []))];
  const bundles = [];
  try {
    // Parse all entrypoints before replacing any declaration another entrypoint might import.
    for (const target of targets) {
      const bundle = await rollup({
        input: join(packageRoot, target),
        external: id => id.startsWith('node:') || builtinModules.includes(id)
          || peers.some(peer => id === peer.name || id.startsWith(peer.prefix)),
        plugins: [dts({ respectExternal: true })],
      });
      bundles.push({ bundle, target });
    }
    for (const { bundle, target } of bundles) await bundle.write({ file: join(packageRoot, target), format: 'es' });
  } finally {
    for (const { bundle } of bundles) await bundle.close();
  }
}
