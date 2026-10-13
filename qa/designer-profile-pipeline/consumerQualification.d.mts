export type PackedConsumerId = 'packed-exports' | 'core-node' | 'core-browser' | 'vue-browser' | 'react-browser' | 'vanilla-browser' | 'mcp-node' | 'vscode-assets';
export interface PackedConsumerQualification {
  readonly id: PackedConsumerId;
  readonly status: 'passed' | 'failed';
  readonly evidence: { readonly path: string; readonly sha256: `sha256:${string}` };
  readonly interaction?: string;
  readonly clickedNodeIdentity?: string;
  readonly browser?: {
    readonly version: string;
    readonly executable: string;
    readonly platform: string;
    readonly viewport: { readonly width: number; readonly height: number };
  };
  readonly reason?: string;
  readonly [key: string]: unknown;
}
export interface PackedConsumerQualificationReport {
  readonly schemaVersion: 1;
  readonly consumers: readonly PackedConsumerQualification[];
  readonly failures: readonly string[];
  /** Raw SHA-256 values keyed by durable checkout-relative production/evidence input paths. */
  readonly inputHashes: Readonly<Record<string, string>>;
  readonly browserPass?: {
    readonly engine: 'chromium';
    readonly launches: 1;
    readonly version: string;
    readonly executable: string;
  };
}
export function collectPackedConsumerQualification(options: {
  readonly root: string;
  readonly outputDirectory: string;
  readonly vsixArchive?: string;
}): Promise<PackedConsumerQualificationReport>;

export function qualifyMcpLaunchOrigin(options: {
  readonly entry: string;
  readonly installationRoot: string;
  readonly checkoutRoot: string;
  readonly expectedSha256: string;
}): Promise<{ entry: string; installationRoot: string; sha256: string }>;

export function collectMcpLaunchQualification(options: {
  readonly root: string;
  readonly outputDirectory: string;
  readonly archives: readonly string[];
}): Promise<{
  readonly schemaVersion: 1;
  readonly cwd: string;
  readonly controllerNodeVersion: string;
  readonly failures: readonly string[];
  readonly [key: string]: unknown;
}>;
