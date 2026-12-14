// Bundles the example from the PACKED @beehexa/graphkit tarball, the bytes a consumer installs,
// rather than from the workspace source. Run `yarn build` at the repository root first.
//
//   node build.mjs           pack, extract and bundle into dist/
//   node build.mjs --serve   the same, then serve dist/ on http://127.0.0.1:4174
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../..');
const core = join(repo, 'packages/graphkit');
const out = join(here, 'dist');
const packed = join(out, 'packed');
const tarball = join(out, 'graphkit.tgz');

if (!existsSync(join(core, 'dist/index.js'))) throw new Error('packages/graphkit/dist is missing: run `yarn build` at the repository root first.');
rmSync(out, { recursive: true, force: true });
const target = join(packed, 'node_modules/@beehexa/graphkit');
mkdirSync(target, { recursive: true });
execFileSync('yarn', ['pack', '--out', tarball], { cwd: core, stdio: 'ignore' });
execFileSync('tar', ['-xzf', tarball, '-C', target, '--strip-components=1']);

// Resolve graphkit (and its subpaths, through its `exports` map) from the extracted tarball only.
// Its own dependencies resolve from the workspace install.
const fromTarball = {
  name: 'graphkit-from-tarball',
  setup(b) {
    b.onResolve({ filter: /^@beehexa\/graphkit(\/.*)?$/ }, async args => {
      if (args.pluginData === 'tarball') return undefined;
      const result = await b.resolve(args.path, { kind: args.kind, resolveDir: packed, pluginData: 'tarball' });
      return result.errors.length ? { errors: result.errors } : { path: result.path };
    });
  },
};
const options = {
  entryPoints: [join(here, 'main.ts')],
  bundle: true,
  format: 'esm',
  outdir: out,
  metafile: true,
  logLevel: 'warning',
  nodePaths: [join(repo, 'node_modules')],
  plugins: [fromTarball],
};
const result = await build(options);
const inputs = Object.keys(result.metafile.inputs);
const fromSource = inputs.filter(input => input.startsWith(relative(process.cwd(), core) + '/'));
if (fromSource.length) throw new Error(`The bundle read the workspace source instead of the tarball: ${fromSource[0]}`);
if (!inputs.some(input => input.includes('dist/packed/node_modules/@beehexa/graphkit/dist/'))) throw new Error('The bundle does not contain the packed graphkit.');
copyFileSync(join(here, 'index.html'), join(out, 'index.html'));
console.log(`Bundled from ${relative(repo, tarball)}: ${relative(repo, out)}/index.html`);

if (process.argv.includes('--serve')) {
  const server = await (await context(options)).serve({ servedir: out, host: '127.0.0.1', port: 4174 });
  console.log(`graphkit vanilla example: http://127.0.0.1:${server.port}/`);
}
