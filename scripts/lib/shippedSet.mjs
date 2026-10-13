/**
 * Which third-party packages does the `.vsix` actually SHIP? Asked of the bundler, which is the only
 * thing that knows.
 *
 * Separated from `check-shipped-deps.mjs` for one reason: **a spec can import this and cannot import
 * that.** The gate script is a program — it refuses, it exits, it runs Trivy — so the only way a test
 * could reach its derivation would be to shell out and read prose. Here the derivation is a value, and
 * `test/shippedSet.spec.ts` asserts on it directly: that `es-toolkit` resolves at the version installed
 * on disk (the package Trivy's yarn parser loses), that mermaid's transitives land in the webview bundle
 * and not in the host bundles, and that nothing is resolved from a hand-written list.
 *
 * ⛔ **Nothing here exits or logs.** Refusals belong to the caller, because the caller is the thing with
 * a tag, an exit code and a reader. A library that called `process.exit` could not be tested by the spec
 * that exists to stop it drifting.
 *
 * ### Versions come from `node_modules`, never from a lockfile
 *
 * `versionAt()` reads the `package.json` sitting beside the code esbuild actually read. That is not a
 * convenience, it is the correction: Trivy v0.70.0's `yarn.lock` parser loses sync on a
 * `dependenciesMeta` block keyed by `name@version` descriptors, drops the enclosing package, and emits
 * a package that is not installed. `es-toolkit` 1.50.0 is dropped that way in this repository and
 * `vitepress-plugin-sandpack` 1.50.0 — which has no `resolution:` entry anywhere — appears instead. The
 * bytes on disk cannot disagree with themselves, so they are the authority. See
 * `check-shipped-deps.mjs` for the whole finding.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const NODE_MODULES = 'node_modules/';

/**
 * The package a bundled input belongs to, or `undefined` for our own source.
 *
 * `lastIndexOf` rather than `indexOf`, deliberately: an input under
 * `node_modules/a/node_modules/b/index.js` is `b`'s code, not `a`'s, and `b`'s identity is what a CVE
 * would be filed against. The DIRECTORY comes back beside the name because that is where the version is
 * read from — a hoisted copy at the tree root can be a different version entirely, and attributing the
 * wrong version to a bundle is how a gate either misses a finding or invents one. It doubles as an
 * npm-lockfile key, which `node_modules/`-rooted paths already are.
 */
export function packageOf(input) {
  const at = String(input).lastIndexOf(NODE_MODULES);
  if (at === -1) return undefined;
  const root = String(input).slice(0, at + NODE_MODULES.length);
  const parts = String(input).slice(at + NODE_MODULES.length).split('/');
  if (parts[0]?.startsWith('@')) {
    if (!parts[1]) return undefined;
    return { name: `${parts[0]}/${parts[1]}`, dir: `${root}${parts[0]}/${parts[1]}` };
  }
  if (!parts[0]) return undefined;
  return { name: parts[0], dir: `${root}${parts[0]}` };
}

/**
 * The version that was BUNDLED — from the manifest beside the code esbuild read.
 *
 * `undefined` rather than a placeholder on failure, so the caller has to decide. It decides by refusing:
 * a package scanned at the wrong version, or silently dropped from the scan, is the whole failure mode
 * this gate closes.
 */
export function versionAt(dir) {
  try {
    const version = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
    return typeof version === 'string' && version.trim() !== '' ? version : undefined;
  } catch {
    return undefined;
  }
}


/** `shipped` collapsed to name → the set of versions bundled under that name. */
export function versionsByName(shipped) {
  const byName = new Map();
  for (const entry of shipped.values()) {
    const versions = byName.get(entry.name) ?? new Set();
    versions.add(entry.version);
    byName.set(entry.name, versions);
  }
  return byName;
}

/**
 * The same installed-package derivation for actual artifact-owned production graphs.
 * Outputs, including private/dynamic runtime roles, are supplied by their build owner.
 */
export function deriveShippedSetFromGraphs(graphs, { workingDirectory = process.cwd(), dynamicDependencies = [] } = {}) {
  const shipped = new Map();
  const unresolved = [];
  for (const graph of graphs) {
    if (!graph.metafile?.outputs || Object.keys(graph.metafile.outputs).length === 0) {
      throw new Error(`${graph.role}: no production output graph`);
    }
    for (const [bundle, output] of Object.entries(graph.metafile.outputs)) {
      for (const input of Object.keys(output.inputs ?? {})) {
        const found = packageOf(input);
        if (!found) continue;
        const dir = resolve(workingDirectory, found.dir);
        const version = versionAt(dir);
        if (!version) { unresolved.push({ ...found, dir, bundle }); continue; }
        const prior = shipped.get(dir);
        const packageRelativeInput = input.slice(found.dir.length + 1);
        if (prior) { prior.bundles.add(bundle); prior.inputs.add(packageRelativeInput); }
        else shipped.set(dir, { name: found.name, version, bundles: new Set([bundle]), inputs: new Set([packageRelativeInput]) });
      }
    }
  }
  for (const dependency of dynamicDependencies) {
    const version = versionAt(dependency.dir);
    if (!version || version !== dependency.version) throw new Error(`Dynamic ${dependency.name}: installed version mismatch`);
    const prior = shipped.get(dependency.dir);
    if (prior) prior.bundles.add(dependency.entry);
    else shipped.set(dependency.dir, { name: dependency.name, version, bundles: new Set([dependency.entry]), inputs: new Set(dependency.files ?? [dependency.entry]) });
  }
  if (unresolved.length) throw new Error(`Unresolved shipped identities: ${JSON.stringify(unresolved)}`);
  return { shipped, unresolved, graphs };
}
