#!/usr/bin/env node
/**
 * Writes the release version into every publishable workspace manifest.
 *
 *   node scripts/stamp-release-version.mjs <tag> [--root <repository directory>]
 *
 * Only the publishable packages (`scripts/lib/workspaces.mjs`) are stamped. The private root
 * and the private examples carry no version that ships.
 *
 * A binding must name the core through the `workspace:` protocol. Yarn rewrites `workspace:^`
 * to `^<stamped version>` when it packs, so a binding can only ever name the core version that
 * the same release publishes. A literal range is refused: it could name a core version that
 * does not exist (AD-6).
 *
 * Every manifest is read and checked before any file is written, so a refusal leaves the tree
 * unchanged.
 */
import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { versionFromTag } from './releaseVersion.mjs';
import { DEPENDENCY_SECTIONS, isEntryPoint, option, publishableWorkspaces, readJson, RELEASE_ORDER } from './lib/workspaces.mjs';

/**
 * @param {string} root Repository directory.
 * @param {string} tag Release tag or version.
 * @returns {{ version: string, stamped: string[] }}
 */
export function stampReleaseVersion(root, tag) {
  const version = versionFromTag(tag);
  const workspaces = publishableWorkspaces(root);
  const problems = [];
  for (const { manifest, manifestPath } of workspaces) {
    for (const section of [...DEPENDENCY_SECTIONS, 'devDependencies']) {
      for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
        if (RELEASE_ORDER.includes(name) && !String(spec).startsWith('workspace:')) {
          problems.push(`${relative(root, manifestPath)}: ${section}.${name} = "${spec}" must use the workspace: protocol.`);
        }
      }
    }
  }
  if (problems.length) throw new Error(`Refusing to stamp ${version}:\n  ${problems.join('\n  ')}`);

  for (const { manifest, manifestPath } of workspaces) {
    manifest.version = version;
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
  const wrong = workspaces.filter(({ manifestPath }) => readJson(manifestPath).version !== version);
  if (wrong.length) throw new Error(`Stamped ${version}, but ${wrong.map((w) => w.name).join(', ')} did not take it.`);
  return { version, stamped: workspaces.map((w) => w.name) };
}

if (isEntryPoint(import.meta.url)) {
  try {
    const tag = process.argv[2];
    if (!tag || tag.startsWith('--')) throw new Error('Usage: node scripts/stamp-release-version.mjs <tag> [--root <dir>]');
    const { version, stamped } = stampReleaseVersion(option(process.argv, '--root', process.cwd()), tag);
    console.log(`Stamped ${version} into ${stamped.length} package(s): ${stamped.join(', ')}`);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
