// Bundles the example from the PACKED @beehexa/graphkit and @beehexa/graphkit.vue tarballs, the bytes a consumer
// installs, rather than from the workspace source. Run `yarn build` at the repository root first.
//
//   node build.mjs           pack, extract and bundle into dist/
//   node build.mjs --serve   the same, then serve dist/ on http://127.0.0.1:4175
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, context } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../..');
const out = join(here, 'dist');
const packed = join(out, 'packed');
// Each package: its workspace directory and the name it is installed under.
const packages = [
  { name: '@beehexa/graphkit', dir: join(repo, 'packages/graphkit') },
  { name: '@beehexa/graphkit.vue', dir: join(repo, 'packages/graphkit.vue') },
];

for (const { dir } of packages) if (!existsSync(join(dir, 'dist/index.js'))) throw new Error(`${relative(repo, dir)}/dist is missing: run \`yarn build\` at the repository root first.`);
rmSync(out, { recursive: true, force: true });
for (const { name, dir } of packages) {
  const target = join(packed, 'node_modules', name);
  const tarball = join(out, `${name.replace(/^@[^/]+\//, '')}.tgz`);
  mkdirSync(target, { recursive: true });
  execFileSync('yarn', ['pack', '--out', tarball], { cwd: dir, stdio: 'ignore' });
  execFileSync('tar', ['-xzf', tarball, '-C', target, '--strip-components=1']);
}

// Resolve graphkit and the binding (and their subpaths, through their `exports` maps) from the extracted tarballs
// only. Vue and the core's own dependencies resolve from the workspace install.
const fromTarball = {
  name: 'graphkit-from-tarball',
  setup(b) {
    b.onResolve({ filter: /^@beehexa\/graphkit(\.vue)?(\/.*)?$/ }, async args => {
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
  define: { 'process.env.NODE_ENV': '"production"', __VUE_OPTIONS_API__: 'false', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  nodePaths: [join(repo, 'node_modules')],
  plugins: [fromTarball],
};
const result = await build(options);
const inputs = Object.keys(result.metafile.inputs);
for (const { name, dir } of packages) {
  const fromSource = inputs.find(input => input.startsWith(relative(process.cwd(), dir) + '/'));
  if (fromSource) throw new Error(`The bundle read the workspace copy of ${name} instead of its tarball: ${fromSource}`);
  if (!inputs.some(input => input.includes(`dist/packed/node_modules/${name}/dist/`))) throw new Error(`The bundle does not contain the packed ${name}.`);
}
copyFileSync(join(here, 'index.html'), join(out, 'index.html'));
console.log(`Bundled from ${packages.map(({ name }) => name).join(' and ')} tarballs: ${relative(repo, out)}/index.html`);

if (process.argv.includes('--serve')) {
  const server = await (await context(options)).serve({ servedir: out, host: '127.0.0.1', port: 4175 });
  console.log(`graphkit Vue example: http://127.0.0.1:${server.port}/`);
}
