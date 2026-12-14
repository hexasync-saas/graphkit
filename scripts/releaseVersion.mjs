#!/usr/bin/env node
/**
 * Turns a release tag into the version that will be published, or refuses.
 *
 *   node scripts/releaseVersion.mjs 2612.14.1     → prints 2612.14.1
 *   node scripts/releaseVersion.mjs 2612.04.1     → prints 2612.4.1   (the day may be padded)
 *   node scripts/releaseVersion.mjs 2612.32.1     → exits 1, not a day of the month
 *
 * The tag is `YYMM.DD.N`: the N-th release on that day. The tag decides the version; the
 * `version` in a package manifest is a placeholder and is never what ships.
 *
 * A copy of `hexasync-templates-vscode-ext/scripts/releaseVersion.mjs`, on purpose: both
 * repositories release on one scheme and neither may read the other's checkout (AGENTS.md
 * rule 4). `scripts/__tests__/releaseVersion.test.mjs` pins the same cases.
 *
 * As a CLI it also writes `PACKAGE_VERSION=<v>` to `$GITHUB_ENV` and `version=<v>` to
 * `$GITHUB_OUTPUT` when those files exist.
 */
import { appendFileSync } from 'node:fs';
import { isEntryPoint } from './lib/workspaces.mjs';

/** Raised for anything that must stop the release. */
export class ReleaseTagError extends Error {}

/**
 * @param {string} tag The git tag, e.g. `2612.14.1`. A `v` or `release-` prefix is tolerated.
 * @returns {string} The npm version to publish.
 */
export function versionFromTag(tag) {
  if (typeof tag !== 'string' || tag.trim() === '') {
    throw new ReleaseTagError('No tag was given, so there is no version to publish.');
  }
  const version = tag.trim().replace(/^release-/, '').replace(/^v/, '');
  if (!/^\d{4}\.\d{1,2}\.\d+$/.test(version)) {
    throw new ReleaseTagError(`Tag '${tag}' is not YYMM.DD.N, for example 2612.14.1 (first release on 14 Dec 2026).`);
  }
  const [yymm, day, count] = version.split('.');
  // Stripping a leading zero from yymm would change which month it names, so it is refused.
  if (/^0/.test(yymm)) {
    throw new ReleaseTagError(`Tag '${tag}' has a leading zero in its YYMM segment ('${yymm}'); semver forbids it.`);
  }
  if (Number(day) < 1 || Number(day) > 31) {
    throw new ReleaseTagError(`Tag '${tag}' has day '${day}', which is not a day of the month.`);
  }
  if (Number(count) < 1) {
    throw new ReleaseTagError(`Tag '${tag}' has count '${count}'. The first release of a day is 1, not 0.`);
  }
  const month = Number(yymm.slice(2));
  if (month < 1 || month > 12) {
    throw new ReleaseTagError(`Tag '${tag}' has month '${yymm.slice(2)}' in its YYMM segment, which is not a month.`);
  }
  return `${yymm}.${Number(day)}.${Number(count)}`;
}

if (isEntryPoint(import.meta.url)) {
  const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME;
  try {
    const version = versionFromTag(tag);
    process.stdout.write(`${version}\n`);
    if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `PACKAGE_VERSION=${version}\n`);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
  } catch (error) {
    if (!(error instanceof ReleaseTagError)) throw error;
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
