#!/usr/bin/env node
/**
 * Publishes exactly the tarballs that `check-package-payloads.mjs --out <dir>` verified.
 *
 *   node scripts/publish-verified-tarballs.mjs --dir <dir> --version <v> [--dry-run]
 *
 * Before anything is published it checks every tarball against `payloads.json`: same file,
 * same sha512 integrity, the release version, and the release order (core first, then the
 * bindings). It never packs or builds, so the bytes published are the bytes verified.
 *
 * Per package, in that order:
 *   - a version already on npm is skipped (a version is never re-published);
 *   - a LICENSE that still carries the DRAFT banner stops a real publish (the licence text
 *     itself says so); a dry run reports it and continues;
 *   - `npm publish <tarball> --access public --provenance=false --ignore-scripts`, with
 *     `--dry-run` in a dry run, which sends nothing to the registry.
 *
 * `NPM_BIN` overrides the npm executable (the spec uses a stand-in).
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { versionFromTag } from './releaseVersion.mjs';
import { DRAFT_LICENCE, integrity, isEntryPoint, option, readJson, RELEASE_ORDER, run } from './lib/workspaces.mjs';

/** Reads and checks `payloads.json` against the files beside it. */
export function verifiedPayloads(dir, version) {
  const payloads = readJson(join(dir, 'payloads.json'));
  const problems = [];
  if (!Array.isArray(payloads) || payloads.length === 0) throw new Error(`${dir}/payloads.json lists no tarball.`);
  const order = payloads.map((p) => RELEASE_ORDER.indexOf(p.name));
  if (order.some((index) => index < 0)) problems.push(`payloads.json names a package outside ${RELEASE_ORDER.join(', ')}.`);
  if (order.some((index, i) => i > 0 && index <= order[i - 1])) problems.push('payloads.json is not in release order (core first).');
  if (payloads[0]?.name !== RELEASE_ORDER[0]) problems.push(`the first package must be ${RELEASE_ORDER[0]}.`);
  for (const payload of payloads) {
    const file = join(dir, payload.file);
    if (payload.version !== version) problems.push(`${payload.name} is ${payload.version}, the release is ${version}.`);
    if (!existsSync(file)) problems.push(`${payload.file} is missing.`);
    else if (integrity(file) !== payload.integrity) problems.push(`${payload.file} does not match its verified integrity.`);
  }
  if (problems.length) throw new Error(`Refusing to publish unverified bytes:\n  ${problems.join('\n  ')}`);
  return payloads;
}

/** `true` when name@version is on the registry, `false` on E404; throws when npm cannot tell. */
function onRegistry(npm, name, version) {
  const view = run(npm, ['view', `${name}@${version}`, 'version', '--json']);
  if (view.status === 0) return view.stdout.trim() !== '';
  if (/E404|404 Not Found/.test(`${view.stdout}${view.stderr}`)) return false;
  throw new Error(`npm view ${name}@${version} failed (exit ${view.status}):\n${view.stdout}${view.stderr}`);
}

function licenceOf(tarball) {
  const result = run('tar', ['-xzOf', tarball, 'package/LICENSE']);
  return result.status === 0 ? result.stdout : '';
}

export function publishVerifiedTarballs({ dir, version, dryRun }) {
  const npm = process.env.NPM_BIN || 'npm';
  const payloads = verifiedPayloads(resolve(dir), version);
  const summary = [];
  for (const payload of payloads) {
    const tarball = join(resolve(dir), payload.file);
    if (onRegistry(npm, payload.name, payload.version)) {
      console.log(`::notice::${payload.name}@${payload.version} is already on npm; skipped.`);
      summary.push(`${payload.name}@${payload.version}: skipped (already on npm)`);
      continue;
    }
    if (DRAFT_LICENCE.test(licenceOf(tarball))) {
      const message = `${payload.name}: LICENSE still carries the DRAFT banner (owner decision O-1).`;
      if (!dryRun) throw new Error(`${message} Nothing after this point was published.`);
      console.log(`::warning::${message} A real release would stop here.`);
    }
    const args = ['publish', tarball, '--access', 'public', '--provenance=false', '--ignore-scripts'];
    if (dryRun) args.push('--dry-run');
    const published = run(npm, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    if (published.status !== 0) throw new Error(`npm publish ${payload.file} failed (exit ${published.status}).`);
    summary.push(`${payload.name}@${payload.version}: ${dryRun ? 'dry run, not published' : 'published'}`);
  }
  return summary;
}

if (isEntryPoint(import.meta.url)) {
  try {
    const argv = process.argv;
    const dir = option(argv, '--dir');
    const tag = option(argv, '--version');
    if (!dir || !tag) throw new Error('Usage: node scripts/publish-verified-tarballs.mjs --dir <dir> --version <v> [--dry-run]');
    const dryRun = argv.includes('--dry-run');
    if (dryRun) console.log('::notice::DRY RUN: npm publish runs with --dry-run; nothing reaches the registry.');
    for (const line of publishVerifiedTarballs({ dir, version: versionFromTag(tag), dryRun })) console.log(line);
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
