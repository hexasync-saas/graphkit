/**
 * Types for the shipped-package derivation.
 *
 * The implementation is plain ESM (`.mjs`) because the build scripts are not compiled — but the tests
 * ARE type-checked, so a declaration file beats a `@ts-expect-error` suppression: it type-checks the
 * call sites instead of silencing them. Same reasoning, same shape as `linkMode.d.mts` beside it.
 */

/** One installed copy of one bundled package. */
export interface ShippedPackage {
  /** The npm package name, `@scope/name` included. */
  readonly name: string;
  /** The version read from that copy's own `package.json` — never from a lockfile. */
  readonly version: string;
  /** Which built bundles carry it, by `outfile`. */
  readonly bundles: Set<string>;
  /** Package-relative covered inputs actually observed by the artifact owner. */
  readonly inputs?: Set<string>;
}


/** `node_modules/a/node_modules/b/index.js` → `{ name: 'b', dir: 'node_modules/a/node_modules/b' }`. */
export declare function packageOf(input: string): { name: string; dir: string } | undefined;

/** The `version` from `<dir>/package.json`, or `undefined` when it cannot be read. */
export declare function versionAt(dir: string): string | undefined;


export declare function versionsByName(
  shipped: Map<string, ShippedPackage>,
): Map<string, Set<string>>;

export declare function deriveShippedSetFromGraphs(
  graphs: { role: string; metafile: import('esbuild').Metafile }[],
  options?: {
    workingDirectory?: string;
    dynamicDependencies?: { name: string; version: string; dir: string; entry: string; files?: string[] }[];
  },
): { shipped: Map<string, ShippedPackage>; unresolved: { name: string; dir: string; bundle: string }[]; graphs: { role: string; metafile: import('esbuild').Metafile }[] };
