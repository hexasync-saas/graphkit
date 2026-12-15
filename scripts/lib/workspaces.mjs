/**
 * Shared helpers for the release and check scripts: which workspaces are
 * publishable, in which order they publish, and how a workspace is packed.
 *
 * The publishable set is a fixed list of names, not a scan result. A package
 * that is not on the list and is not `private` stops every check, so an example
 * that forgot `"private": true` can never reach the registry. A listed package
 * that does not exist yet (a binding before its step lands) is skipped.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Publish order: the core first, then the bindings that peer on it. */
export const RELEASE_ORDER = Object.freeze(['@beehexa/graphkit', '@beehexa/graphkit.vue', '@beehexa/graphkit.react']);

export const DEPENDENCY_SECTIONS = Object.freeze(['dependencies', 'peerDependencies', 'optionalDependencies']);

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/** True when the module at `metaUrl` is the process entry point. */
export function isEntryPoint(metaUrl) {
  return Boolean(process.argv[1]) && metaUrl === pathToFileURL(resolve(process.argv[1])).href;
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Value of `--name <value>` on argv, or `fallback`. */
export function option(argv, name, fallback = undefined) {
  const at = argv.indexOf(name);
  if (at < 0) return fallback;
  const value = argv[at + 1];
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value.`);
  return value;
}

/** Workspace directories from the root `workspaces` field: exact paths and `dir/*` patterns. */
export function workspaceDirs(root, manifest = readJson(join(root, 'package.json'))) {
  const patterns = Array.isArray(manifest.workspaces) ? manifest.workspaces : manifest.workspaces?.packages ?? [];
  return patterns.flatMap((pattern) => {
    if (!pattern.endsWith('/*')) return existsSync(join(root, pattern)) ? [join(root, pattern)] : [];
    const parent = join(root, pattern.slice(0, -2));
    if (!existsSync(parent)) return [];
    return readdirSync(parent)
      .sort()
      .map((name) => join(parent, name))
      .filter((dir) => statSync(dir).isDirectory());
  });
}

/**
 * The publishable workspaces that exist, in release order.
 * @returns {{ name: string, dir: string, manifestPath: string, manifest: Record<string, any> }[]}
 */
export function publishableWorkspaces(root = repoRoot) {
  const found = new Map();
  for (const dir of workspaceDirs(root)) {
    const manifestPath = join(dir, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath);
    if (manifest.private === true) continue;
    const where = relative(root, manifestPath);
    if (!RELEASE_ORDER.includes(manifest.name)) {
      throw new Error(
        `${where}: '${manifest.name}' is not private and is not one of ${RELEASE_ORDER.join(', ')}. ` +
          'Mark it "private": true, or add it to RELEASE_ORDER in scripts/lib/workspaces.mjs.',
      );
    }
    if (found.has(manifest.name)) throw new Error(`${where}: duplicate package name '${manifest.name}'.`);
    found.set(manifest.name, { name: manifest.name, dir, manifestPath, manifest });
  }
  if (!found.has(RELEASE_ORDER[0])) throw new Error(`The core package ${RELEASE_ORDER[0]} was not found under the workspaces.`);
  return RELEASE_ORDER.filter((name) => found.has(name)).map((name) => found.get(name));
}

/** `@beehexa/graphkit.vue` + `2612.14.1` → `graphkit.vue-2612.14.1.tgz`. */
export function tarballName(name, version) {
  return `${name.replace(/^@[^/]+\//, '')}-${version}.tgz`;
}

export function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw new Error(`${command} could not start: ${result.error.message}`);
  return result;
}

/** Packs one workspace with Yarn (so `workspace:` ranges are rewritten) and returns the tarball path. */
export function packWorkspace(root, workspace, outDir) {
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, tarballName(workspace.name, workspace.manifest.version));
  const result = run('yarn', ['workspace', workspace.name, 'pack', '--out', out], { cwd: root });
  if (result.status !== 0 || !existsSync(out)) {
    throw new Error(`yarn pack failed for ${workspace.name} (exit ${result.status}):\n${result.stdout}${result.stderr}`);
  }
  return out;
}

/** Extracts a tarball into a fresh temporary directory; the package is under `<dir>/package`. */
export function extractTarball(tarball) {
  const dir = mkdtempSync(join(tmpdir(), 'graphkit-tgz-'));
  const result = run('tar', ['-xzf', tarball, '-C', dir]);
  if (result.status !== 0) {
    rmSync(dir, { recursive: true, force: true });
    throw new Error(`tar could not extract ${tarball}: ${result.stderr}`);
  }
  return dir;
}

/** Every file in a directory tree, as `/`-separated paths relative to it. */
export function listFiles(dir, prefix = '') {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listFiles(dir, path) : [path];
  });
}

/** npm-style integrity (`sha512-<base64>`) of a file. */
export function integrity(path) {
  return `sha512-${createHash('sha512').update(readFileSync(path)).digest('base64')}`;
}

/** A line that starts with `DRAFT` marks a licence the owner has not approved. */
export const DRAFT_LICENCE = /^[\s=]*DRAFT\b/m;
