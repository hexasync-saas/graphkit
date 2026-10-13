/**
 * Hand-written types for `mcpTreeSize.mjs` — see the note in `releaseEnvironments.d.mts` for why
 * these are declaration files rather than `allowJs`.
 */

export interface McpTreeMeasurement {
  readonly fileCount: number;
  readonly unpackedBytes: number;
  readonly compressedBytes: number;
}


export function measureMcpTree(directory: string | URL): Promise<McpTreeMeasurement>;
