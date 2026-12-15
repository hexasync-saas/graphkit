#!/usr/bin/env node
/**
 * Fails when the root `package.json`, a workspace `package.json` or `yarn.lock` resolves a
 * dependency through `portal:`, `link:` or a `file:../` path that leaves the package.
 *
 * Each of them points at a directory on the author's machine (for example a sibling checkout).
 * A build from such a tree reads another repository's working copy, which AGENTS.md rule 4
 * forbids, and nothing it produces is reproducible from this repository alone. Use a registry
 * version or `workspace:`.
 *
 *   node scripts/check-dependency-protocols.mjs [--root <repository directory>]
 *
 * Adapted from `hexasync-templates-vscode-ext/scripts/check-dependency-protocols.mjs`, with
 * `file:../` added.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isEntryPoint, option, readJson, repoRoot, workspaceDirs } from './lib/workspaces.mjs';

const FORBIDDEN_SPEC = /^(portal:|link:|file:\.\.(\/|\\|$))/;
const FORBIDDEN_LOCK = /@(portal:|link:|file:\.\.(\/|\\))/;
const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies', 'resolutions', 'overrides'];

/** Every `name -> spec` pair in a manifest section, including nested `overrides` objects. */
function* specs(section, path = []) {
  for (const [name, value] of Object.entries(section ?? {})) {
    if (typeof value === 'string') yield [[...path, name].join(' > '), value];
    else if (value && typeof value === 'object') yield* specs(value, [...path, name]);
  }
}

/**
 * @param {string} root Repository directory.
 * @returns {{ problems: string[], manifests: number, locks: number }}
 */
export function findForbiddenProtocols(root) {
  const problems = [];
  const rootManifest = readJson(join(root, 'package.json'));
  let manifests = 0;
  let locks = 0;
  for (const dir of [root, ...workspaceDirs(root, rootManifest)]) {
    const manifestFile = join(dir, 'package.json');
    if (existsSync(manifestFile)) {
      manifests++;
      const manifest = dir === root ? rootManifest : readJson(manifestFile);
      for (const section of SECTIONS) {
        for (const [name, spec] of specs(manifest[section])) {
          if (FORBIDDEN_SPEC.test(spec) || FORBIDDEN_LOCK.test(name)) {
            problems.push(`${relative(root, manifestFile)}: ${section}.${name} = "${spec}"`);
          }
        }
      }
    }
    const lockFile = join(dir, 'yarn.lock');
    if (existsSync(lockFile)) {
      locks++;
      readFileSync(lockFile, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          if (FORBIDDEN_LOCK.test(line)) problems.push(`${relative(root, lockFile)}:${index + 1}: ${line.trim()}`);
        });
    }
  }
  return { problems, manifests, locks };
}

if (isEntryPoint(import.meta.url)) {
  const root = option(process.argv, '--root', repoRoot);
  const { problems, manifests, locks } = findForbiddenProtocols(root);
  if (problems.length) {
    console.error(`::error::portal:, link: or file:../ dependency protocol found (${problems.length}). Use a registry version or workspace:.`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log(`No portal:, link: or file:../ dependency in ${manifests} package.json and ${locks} yarn.lock file(s).`);
}
