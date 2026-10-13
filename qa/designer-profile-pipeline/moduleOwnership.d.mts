import type { Metafile } from 'esbuild';

export interface PhysicalPackageIdentity {
  readonly name: string;
  readonly version: string | null;
  /** Canonical physical package root, relative to workingDirectory when contained. */
  readonly root: string;
  readonly manifest: string;
}

export interface PhysicalModuleImport {
  readonly specifier: string;
  readonly kind: string;
  readonly external: boolean;
  readonly externalConfigured: boolean;
  readonly path: string;
  /** Explicit manifest-owned runtime host API; never an installed package identity. */
  readonly host?: 'vscode';
  readonly intrinsic?: 'esbuild-commonjs-runtime';
  /** Bundled input or advertised external runtime targets, never an invented identity. */
  readonly resolvedPaths: readonly string[];
  readonly package: PhysicalPackageIdentity | null;
}

export interface PhysicalModuleInput {
  readonly path: string;
  readonly realpath: string;
  readonly package: PhysicalPackageIdentity | null;
  readonly format: 'esm' | 'cjs' | null;
  readonly emitted: boolean;
  /** Esbuild input path labels coalesced to this one canonical physical file. */
  readonly specifiers: readonly string[];
  readonly imports: readonly PhysicalModuleImport[];
  readonly importers: readonly string[];
  /** One shortest consumer route per direct importer; preserves cycles without path explosion. */
  readonly ancestry: readonly (readonly string[])[];
}

export interface ModuleOwnershipInspection {
  readonly pass: boolean;
  readonly failures: string[];
  readonly inputs: PhysicalModuleInput[];
  /** Actual input, controlling manifest and consumed asset bytes; stable root-relative keys. */
  readonly inputHashes: { readonly path: string; readonly sha256: string }[];
}

export function inspectModuleOwnership(options: {
  readonly metafile: Metafile;
  readonly workingDirectory: string;
  /** Persisted actual entry bytes; maps esbuild's virtual stdin sourcefile to its real input. */
  readonly entry: string;
  /** Explicit consumer roots, not a global framework peer allowlist. */
  readonly entryPackages?: readonly string[];
  readonly external?: readonly string[];
  readonly mode?: 'library' | 'owned-slice' | 'application';
  /** Owning source-build packages; this does not grant undeclared dependency ownership. */
  readonly applicationPackages?: readonly string[];
  readonly sharedPackages?: readonly string[];
}): Promise<ModuleOwnershipInspection>;
