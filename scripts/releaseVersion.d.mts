/**
 * Types for the release-tag validator.
 *
 * The implementation is plain ESM (`.mjs`) because the release scripts are not compiled — but the tests are
 * type-checked, so a declaration file beats a `@ts-expect-error` suppression: it type-checks the call sites
 * instead of silencing them, and it documents the contract in one place. Same reasoning, and same shape, as
 * `lib/linkMode.d.mts` beside it.
 *
 * The sibling CLI repo needs no such file for its copy: `apps/cli`'s tsconfig runs with `noImplicitAny: false`,
 * so an untyped `.mjs` import passes there and fails here. That difference is why the copies are not
 * byte-identical, and it is the only reason.
 */

/** Raised for anything that must stop the release. Thrown, never returned. */
export declare class ReleaseTagError extends Error {}

/**
 * The npm/Marketplace version a tag names, or a throw.
 *
 * @param tag A git tag — `2608.8.4`, or `2608.08.4` with the day padded, optionally `v`- or `release-`
 *   prefixed. Anything that is not `yymm.dd.count` is refused rather than guessed at.
 * @returns The version to publish, with leading zeros normalised away because semver forbids them.
 */
export declare function versionFromTag(tag: string | undefined): string;
