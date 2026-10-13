export interface PackedManifest {
  readonly name?: string;
  readonly license?: string;
  readonly exports?: unknown;
  readonly main?: string;
  readonly types?: string;
  readonly typings?: string;
  readonly browser?: string | Readonly<Record<string, string | false>>;
  readonly bin?: string | Readonly<Record<string, string>>;
  readonly files?: readonly string[];
}

export interface PackedRegularMember {
  readonly name: string;
  readonly sha256?: string;
  readonly size?: number;
}

export interface AdvertisedEntry {
  readonly field: string;
  readonly value?: unknown;
  readonly packageRelative?: boolean;
  readonly unsupported?: true;
}

export function advertisedEntries(manifest: PackedManifest): AdvertisedEntry[];

export function qualifyPackedManifest(
  manifest: PackedManifest,
  files: readonly PackedRegularMember[],
  options?: {
    readonly prefix?: string;
    readonly licenseSha256?: string;
    readonly licenseFile?: string;
    /** Story 8.1: advertised JS and declarations must ship nonzero, inside the `files` allowlist. */
    readonly requireCode?: boolean;
  },
): { readonly failures: string[]; readonly pass: boolean };
