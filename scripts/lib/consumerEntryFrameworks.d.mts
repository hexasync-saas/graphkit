export type Framework = 'react' | 'vue';

export declare const FRAMEWORK_RUNTIMES: Readonly<Record<Framework, readonly string[]>>;
export declare const ARGUED_ENTRY_FRAMEWORKS: Readonly<Record<string, readonly Framework[]>>;
export declare const BARE_APPLICATIONS: readonly Readonly<{
  name: string;
  frameworks: readonly Framework[];
  source: string;
}>[];
export declare const HISTORICAL_BASELINE: Readonly<{ barrelBytes: number; subpathBytes: number }>;

export interface ConsumerEntry {
  readonly entry: string;
  readonly owner: string;
}

export interface RuntimePackageMeasurement {
  readonly packageName: string;
  readonly framework: Framework;
  readonly inputCount: number;
  /** esbuild's `bytesInOutput` summed over this package's inputs in the minified production output. */
  readonly bytes: number;
  /** The first import chain from the measured entry to this package, as esbuild metafile input paths. */
  readonly chain: readonly string[];
}

export interface ConsumerEntryMeasurement {
  /** The export specifier (`@beehexa/<package>[/<subpath>]`) or the bare application's name. */
  readonly entry: string;
  /** The owning package for an export entry; `null` for a bare application. */
  readonly owner: string | null;
  readonly kind: 'export' | 'application';
  /** Minified production output bytes. */
  readonly bytes: number;
  readonly frameworks: readonly Framework[];
  readonly runtimePackages: readonly RuntimePackageMeasurement[];
}

export interface ConsumerEntryReport {
  readonly mode: 'workspace' | 'installed';
  readonly root: string;
  readonly measurements: readonly ConsumerEntryMeasurement[];
}

export declare function listConsumerEntries(
  packagesRoot: string,
  overlay?: ReadonlyMap<string, string>,
): ConsumerEntry[];

export declare function measureConsumerEntries(options: {
  readonly root: string;
  readonly mode?: 'workspace' | 'installed';
  /** Repository-relative path -> replacement source text; workspace mode only. */
  readonly overlay?: Readonly<Record<string, string>>;
  readonly include?: readonly ('exports' | 'applications')[];
}): Promise<ConsumerEntryReport>;

export declare function arguedFrameworksOf(
  measurement: ConsumerEntryMeasurement,
  argued?: Readonly<Record<string, readonly Framework[]>>,
): Framework[];

export declare function consumerEntryFrameworkViolations(
  report: ConsumerEntryReport,
  argued?: Readonly<Record<string, readonly Framework[]>>,
): string[];
