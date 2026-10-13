import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { derivePackageLicensing, generateLicensing, hash } from './lib/artifactLicensing.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function generatePackageLicensing(packageRoot) {
  const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  // Bundled applications generate obligations while their actual input metafiles still exist.
  // Read the resulting shipped licence assets here; minified bundles cannot rederive source ownership.
  if (['@beehexa/workflow-designer-vscode', '@beehexa/workflow-designer-mcp', '@beehexa/workflow-designer-playground'].includes(manifest.name)) {
    const notices = JSON.parse(await readFile(join(packageRoot, 'THIRD-PARTY-NOTICES'), 'utf8'));
    let sources = [];
    try { sources = JSON.parse(await readFile(join(packageRoot, 'SOURCE-AVAILABILITY'), 'utf8')).sources; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const assets = ['THIRD-PARTY-NOTICES', ...(sources.length ? ['SOURCE-AVAILABILITY', ...sources.map(source => source.archive)] : [])];
    const inventory = [];
    for (const path of ['LICENSE', ...assets]) {
      const bytes = await readFile(join(packageRoot, path));
      inventory.push({ path, owner: manifest.name, role: path === 'LICENSE' ? 'first-party-terms' : 'third-party-obligations', bytes: bytes.length, sha256: hash(bytes) });
    }
    return { notices, sources, assets, inventory };
  }
  const derived = await derivePackageLicensing(packageRoot);
  return generateLicensing({ artifactRoot: packageRoot, artifact: manifest.name, shipped: derived.shipped, sourceRoot: root });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directories = process.argv.includes('--all')
    ? (await readdir(join(root, 'packages'))).filter(name => name.startsWith('workflow-designer-')).map(name => join(root, 'packages', name))
    : [resolve(process.argv[2] ?? process.cwd())];
  for (const directory of directories) {
    const result = await generatePackageLicensing(directory);
    console.log(`${dirname(directory)}: ${result.notices.packageCount} dependency notices`);
  }
}
