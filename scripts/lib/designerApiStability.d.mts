export type DesignerApiStabilityClass = 'stable' | 'experimental' | 'deprecated' | 'internal';

/** Manifest values are untrusted until every explicit entry has been reviewed. */
export interface DesignerApiStabilityManifest {
  readonly name: string;
  readonly exports?: unknown;
  readonly workflowDesignerApiStability?: unknown;
}

/** Throws for missing, invalid, wildcard or stale entry classifications. */
export declare function assertDesignerApiStability(
  manifest: DesignerApiStabilityManifest,
): Readonly<Record<string, DesignerApiStabilityClass>> | undefined;

/** Validates every Designer workspace manifest and returns the classified entry count. */
export declare function checkDesignerApiStability(root: string): number;
