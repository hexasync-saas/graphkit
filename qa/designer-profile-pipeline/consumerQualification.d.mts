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
  readonly expectedSha256?: string;
}): Promise<{ entry: string; installationRoot: string; sha256: string }>;

export interface McpIndexedDocument {
  readonly uri: string;
  readonly mimeType: string;
}
export interface McpDocumentContent extends McpIndexedDocument {
  readonly text: string;
}
export interface McpProtocolObservation {
  readonly classified: boolean;
  readonly error?: string;
  readonly indexDocuments?: readonly McpIndexedDocument[];
  readonly resourceReads?: readonly {
    readonly uri: string;
    readonly contents: readonly McpDocumentContent[];
  }[];
  readonly [key: string]: unknown;
}
export interface McpRuntimeIdentity {
  readonly entry: string;
  readonly nodeVersion: string;
  readonly executable: string;
  readonly cwd: string;
  readonly packageName: string;
  readonly packageVersion: string;
  readonly origin: { readonly entry: string; readonly installationRoot: string; readonly sha256: string };
  readonly isolation: {
    readonly model: 'node-permission';
    readonly positiveFile: string;
    readonly positiveRead: true;
    readonly childProcessAllowed: false;
    readonly denied: readonly { readonly scope: 'source' | 'bmad' | 'sibling'; readonly path: string; readonly code: 'ERR_ACCESS_DENIED' }[];
  };
}
export interface McpLaunchQualificationReport {
  readonly schemaVersion: 1;
  readonly cwd: string;
  readonly controllerNodeVersion: string;
  readonly archives: readonly { readonly path: string; readonly name: string; readonly version: string }[];
  readonly packageVersion?: string;
  readonly npx?: McpProtocolObservation;
  readonly runtime?: McpRuntimeIdentity;
  readonly vsix?: {
    readonly extensionRoot: string;
    readonly mcpEntry: string;
    readonly documentFiles: readonly string[];
    readonly requiredPaths: readonly string[];
    readonly documentReads: readonly string[];
    readonly probe?: McpProtocolObservation;
    readonly runtime?: McpRuntimeIdentity;
  };
  readonly failures: readonly string[];
}
export function proveMcpRuntimeFilesystem(options: {
  readonly positiveFile: string;
  readonly checkoutRoot: string;
  readonly forbiddenFiles: readonly { readonly scope: 'source' | 'bmad' | 'sibling'; readonly path: string }[];
}): McpRuntimeIdentity['isolation'];
export function assertPortableMcpDocument(uri: string, text: string, machinePaths?: readonly string[]): void;
export function indexedMcpDocuments(text: string, machinePaths?: readonly string[]): McpIndexedDocument[];
export function validateMcpDocumentResponse(uri: string, response: {
  readonly error?: unknown;
  readonly result?: { readonly isError?: boolean; readonly contents?: readonly unknown[] };
}, options?: { readonly mimeType?: string; readonly machinePaths?: readonly string[] }): McpDocumentContent[];
export function collectMcpLaunchQualification(options: {
  readonly root: string;
  readonly outputDirectory: string;
  readonly archives: readonly string[];
  readonly vsixArchive?: string;
}): Promise<McpLaunchQualificationReport>;
