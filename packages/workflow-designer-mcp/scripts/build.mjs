import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { deriveShippedSetFromGraphs } from '../../../scripts/lib/shippedSet.mjs';
import { generateLicensing } from '../../../scripts/lib/artifactLicensing.mjs';
import { bundleStandaloneDeclarations } from '../../../scripts/bundle-standalone-declarations.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// Knowledge generation introspects the MCP API; bootstrap it from committed
// sources before regenerating and compiling the final embedded knowledge.
execFileSync(process.platform === 'win32' ? 'yarn.cmd' : 'yarn', ['tsc', '-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' });
execFileSync(process.execPath, ['tools/bundle-designer-knowledge.mjs'], {
  cwd: fileURLToPath(new URL('../../../', import.meta.url)), stdio: 'inherit',
});
execFileSync(process.platform === 'win32' ? 'yarn.cmd' : 'yarn', ['tsc', '-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' });
const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const webSafeModules = (manifest.hexasync.webSafeModules ?? []).map(path => basename(path).replace(/\.ts$/, '.js'));
const entries = (await readdir(new URL('../dist/', import.meta.url)))
  .filter(name => name.endsWith('.js') && !webSafeModules.includes(name))
  .map(name => fileURLToPath(new URL(`../dist/${name}`, import.meta.url)));
const result = await build({
  absWorkingDir: root, entryPoints: entries, outdir: 'dist', bundle: true, allowOverwrite: true,
  minify: true, format: 'esm', platform: 'node', target: 'node20', external: ['jsonata'], metafile: true,
  banner: { js: "import { createRequire as __bwdCreateRequire } from 'node:module';\nconst require = __bwdCreateRequire(import.meta.url);" },
});
const require = createRequire(new URL('../package.json', import.meta.url));
const jsonataRoot = dirname(require.resolve('jsonata/package.json'));
const shipped = deriveShippedSetFromGraphs([{ role: 'mcp-runtime', metafile: result.metafile }], {
  workingDirectory: root,
  dynamicDependencies: [{ name: 'jsonata', version: '2.2.2', dir: jsonataRoot, entry: 'Node evaluation worker', files: ['jsonata.js'] }],
});
await generateLicensing({
  artifactRoot: root, artifact: '@beehexa/workflow-designer-mcp', shipped: shipped.shipped,
  sourceRoot: fileURLToPath(new URL('../../../', import.meta.url)),
});
await bundleStandaloneDeclarations(root);
