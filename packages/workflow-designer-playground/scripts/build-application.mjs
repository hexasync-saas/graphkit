import { build } from 'esbuild';
import { copyFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveShippedSetFromGraphs } from '../../../scripts/lib/shippedSet.mjs';
import { generateLicensing } from '../../../scripts/lib/artifactLicensing.mjs';
import { bundleStandaloneDeclarations } from '../../../scripts/bundle-standalone-declarations.mjs';

const root = new URL('../', import.meta.url);
const workingDirectory = fileURLToPath(root);
const application = await build({
  absWorkingDir: workingDirectory, entryPoints: ['src/application.ts'],
  outfile: 'dist/application.js', bundle: true, platform: 'browser', format: 'esm',
  target: ['chrome120', 'firefox121', 'safari17.2'], metafile: true,
});
const entries = (await readdir(new URL('dist/', root)))
  .filter(name => name.endsWith('.js') && name !== 'application.js')
  .map(name => fileURLToPath(new URL(`dist/${name}`, root)));
const library = await build({
  absWorkingDir: workingDirectory, entryPoints: entries, outdir: 'dist', bundle: true, allowOverwrite: true,
  format: 'esm', platform: 'neutral', target: 'es2022', metafile: true,
  external: ['@vue-flow/core', '@xyflow/react', 'react', 'react-dom', 'vue', 'jsonata', 'node:*'],
  loader: { '.css': 'empty' },
});
for (const file of ['application.html', 'application.css']) {
  await copyFile(new URL(`src/${file}`, root), new URL(`dist/${file}`, root));
}
const require = createRequire(new URL('package.json', root));
const jsonataRoot = dirname(require.resolve('jsonata/package.json'));
const shipped = deriveShippedSetFromGraphs([
  { role: 'playground-application', metafile: application.metafile },
  { role: 'playground-library', metafile: library.metafile },
], { workingDirectory, dynamicDependencies: [{ name: 'jsonata', version: '2.2.2', dir: jsonataRoot, entry: 'Node evaluation worker', files: ['jsonata.js'] }] });
await generateLicensing({
  artifactRoot: workingDirectory, artifact: '@beehexa/workflow-designer-playground', shipped: shipped.shipped,
  sourceRoot: fileURLToPath(new URL('../../', root)),
});

await bundleStandaloneDeclarations(workingDirectory);