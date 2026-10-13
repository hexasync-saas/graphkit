/**
 * The `prepack` of every public `@beehexa/workflow-designer-*` package (Story 8.1).
 *
 * `dist/` is gitignored and each package compiles against its siblings' BUILT declarations
 * (`tsconfig.packages.json` maps `@beehexa/*` to `packages/*\/dist`), so a bare `yarn build` in an
 * unbuilt checkout fails on the first sibling import, and no hook at all ships a manifest-only archive.
 * This runs each required workspace's OWN `yarn run build`, dependencies first, ending at the package
 * being packed — under both `npm pack` and `yarn pack`, whose lifecycles run it from the package directory.
 *
 * Prerequisites are the workspace entries of `dependencies` and `devDependencies` only: a sibling's
 * declarations are needed to compile against it. `peerDependencies` are never traversed — optional
 * native peers stay the consumer's choice and are never built or installed on their behalf.
 */
import { spawnSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { generatePackageLicensing } from './generate-designer-licensing.mjs';
import { checkDesignerApiStability } from './lib/designerApiStability.mjs';
import { prepareNpmConsumerManifest } from './lib/packedDesignerManifest.mjs';

const prerequisiteFields = ['dependencies', 'devDependencies'];

async function workspaceManifests(root) {
  const owners = new Map();
  for (const entry of await readdir(join(root, 'packages'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = join(root, 'packages', entry.name);
    let manifest;
    try { manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')); }
    catch (cause) { if (cause.code === 'ENOENT') continue; throw cause; }
    if (owners.has(manifest.name)) throw new Error(`Duplicate workspace name ${manifest.name}`);
    owners.set(manifest.name, { directory, manifest });
  }
  return owners;
}

/** Workspace names to build, every prerequisite before its dependents, ending at `name`. */
export async function designerBuildPlan(root, name) {
  const owners = await workspaceManifests(root);
  const target = owners.get(name);
  if (!target) throw new Error(`${name} is not a workspace package under ${join(root, 'packages')}`);
  if (target.manifest.private === true) throw new Error(`${name} is private and has no pack route`);
  const plan = [];
  const state = new Map();
  const visit = (current, path) => {
    if (state.get(current) === 'done') return;
    if (state.get(current) === 'visiting') throw new Error(`Workspace dependency cycle: ${[...path, current].join(' -> ')}`);
    state.set(current, 'visiting');
    const { manifest } = owners.get(current);
    if (typeof manifest.scripts?.build !== 'string' || manifest.scripts.build.length === 0) {
      throw new Error(`${current} has no build script but ${path.at(-1) ?? current} requires its build output`);
    }
    for (const field of prerequisiteFields) {
      for (const dependency of Object.keys(manifest[field] ?? {}).sort()) {
        if (owners.has(dependency)) visit(dependency, [...path, current]);
      }
    }
    state.set(current, 'done');
    plan.push(current);
  };
  visit(name, []);
  return plan;
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  checkDesignerApiStability(root);
  const { name } = JSON.parse(await readFile(join(process.cwd(), 'package.json'), 'utf8'));
  const owners = await workspaceManifests(root);
  const plan = await designerBuildPlan(root, name);
  console.log(`[build-designer-package] ${name}: ${plan.join(' -> ')}`);
  for (const workspace of plan) {
    const { directory } = owners.get(workspace);
    console.log(`[build-designer-package] yarn run build in ${workspace}`);
    const result = spawnSync('yarn', ['run', 'build'], { cwd: directory, stdio: 'inherit', shell: process.platform === 'win32' });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`${workspace} build exited ${result.status ?? result.signal} while preparing ${name}`);
    }
  }
  await generatePackageLicensing(process.cwd());
  await prepareNpmConsumerManifest(process.cwd(), owners);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(cause => {
    console.error(`[build-designer-package] ${cause instanceof Error ? cause.message : String(cause)}`);
    process.exit(1);
  });
}
