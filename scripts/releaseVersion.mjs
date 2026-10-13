#!/usr/bin/env node
/**
 * Turns a release tag into the version that will be published, or refuses.
 *
 *   node scripts/releaseVersion.mjs 2608.8.4      → prints 2608.8.4
 *   node scripts/releaseVersion.mjs 2608.08.4     → prints 2608.8.4   (the day may be padded)
 *   node scripts/releaseVersion.mjs 2608.32.1     → exits 1, not a day of the month
 *
 * The tag is `yymm.dd.count` — e.g. `2608.8.4` for the fourth release on 8 Aug 2026.
 *
 * ### THE TAG DECIDES THE VERSION. `package.json` does not (2026-08-08)
 *
 * Asked for directly: *"I really wanted it to be released with the exact release tag to package version so I
 * don't need to update the code every time I need to release."*
 *
 * The workflow applies this to the manifest before packaging, so a release is one tag and nothing else. What
 * `package.json` carries in git is the LAST released version, kept only so the number is not `0.0.0` in a
 * checkout — it is not authoritative and is not what ships.
 *
 * That inverts the previous design, where the manifest was the source of truth and the workflow refused a tag
 * that disagreed with it. That gate worked — it caught `2608.8.2` against a manifest reading `2608.8.1` — but
 * it made every release a bump-commit-tag dance, and the tags that failed still spent their numbers. Three
 * of them did.
 *
 * ### A COPY, and knowingly so
 *
 * The same module lives in `hexasync-cli-nodejs/scripts/releaseVersion.mjs`, which is where it was written.
 * Both repositories release on one scheme, and neither can import from the other: the CLI does not depend on
 * the extension, and the extension's `@beehexa/*` dependencies are template libraries with no business
 * holding release plumbing. Publishing a package for forty lines would be a third thing to version.
 *
 * So it is duplicated, deliberately, and both copies say so. `releaseVersion.spec.ts` pins the same cases in
 * both, which is what would catch them drifting.
 *
 * It lives in a script rather than inline in the workflow for one reason: it is the only thing standing
 * between a mistyped tag and an unintended publish, and a Marketplace version can never be reused once taken.
 */

/** Raised for anything that must stop the release. */
export class ReleaseTagError extends Error {}

/**
 * @param {string} tag The git tag, e.g. `2607.31.1`. A `v` or `release-` prefix is tolerated so
 *   an old-style tag produces a clear error rather than being read as a different version.
 * @returns {string} The npm version to publish.
 */
export function versionFromTag(tag) {
  if (typeof tag !== "string" || tag.trim() === "") {
    throw new ReleaseTagError(
      "No tag was given, so there is no version to publish.",
    );
  }

  const version = tag
    .trim()
    .replace(/^release-/, "")
    .replace(/^v/, "");

  if (!/^\d{4}\.\d{1,2}\.\d+$/.test(version)) {
    throw new ReleaseTagError(
      `Tag '${tag}' is not yymm.dd.count — expected e.g. 2607.31.1 (first release on 31 Jul 2026).`,
    );
  }

  const [yymm, day, count] = version.split(".");

  /**
   * `yymm` cannot be normalised, so a leading zero there is refused rather than mangled.
   *
   * Stripping it would change what the segment MEANS — `0801` is January 2008, and `801` is
   * nothing. Unreachable until the year 2100 (`yy` is 26 here), and refused rather than left to
   * emit an invalid version, because emitting one is the single thing this script exists to prevent.
   */
  if (/^0/.test(yymm)) {
    throw new ReleaseTagError(
      `Tag '${tag}' has a leading zero in its yymm segment ('${yymm}'). Semver forbids leading ` +
        "zeros in a numeric identifier, and unlike the day this one cannot be normalised without " +
        "changing which month it names.",
    );
  }

  if (Number(day) < 1 || Number(day) > 31) {
    throw new ReleaseTagError(
      `Tag '${tag}' has day '${day}', which is not a day of the month.`,
    );
  }

  // `0` is a legal count, but it reads as a mistake and would make the first release of a day
  // look like a zeroth. Rejected so the count is always human-obvious.
  if (Number(count) < 1) {
    throw new ReleaseTagError(
      `Tag '${tag}' has count '${count}'. The first release of a day is 1, not 0.`,
    );
  }

  const month = Number(yymm.slice(2));
  if (month < 1 || month > 12) {
    throw new ReleaseTagError(
      `Tag '${tag}' has month '${yymm.slice(2)}' in its yymm segment, which is not a month.`,
    );
  }

  /**
   * The padding comes off HERE, and only here.
   *
   * `Number()` on each segment, rather than a regex over the string, so `007` and `07` and `7` all
   * arrive at the same version — the checks above have already established that each segment is
   * digits and in range, so there is nothing left for this to get wrong.
   *
   * `yymm` is passed through as written: it is four digits with no leading zero by the check above,
   * so it is already the only form it can take.
   */
  return `${yymm}.${Number(day)}.${Number(count)}`;
}

// Only acts as a CLI when run directly, so the spec can import it without side effects.
if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].split("/").pop())
) {
  const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME;
  try {
    const version = versionFromTag(tag);
    process.stdout.write(`${version}\n`);
    if (process.env.GITHUB_ENV) {
      const { appendFileSync } = await import("node:fs");
      appendFileSync(process.env.GITHUB_ENV, `PACKAGE_VERSION=${version}\n`);
    }
  } catch (error) {
    if (!(error instanceof ReleaseTagError)) throw error;
    // The `::error::` prefix surfaces it as an annotation on the workflow run rather than
    // burying it in the log.
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
