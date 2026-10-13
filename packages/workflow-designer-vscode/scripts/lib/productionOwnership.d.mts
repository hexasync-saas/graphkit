export const REQUIRED_PRODUCTION_OUTPUTS: Readonly<Record<string, string>>;
export function validateProductionOwnershipGraphs(productionOwnership: unknown): string[];
export interface VsixOwnership {
  graphs?: Array<{ outputs: Array<{ path: string }> }>;
  dynamicDependencies?: Array<{ files: Array<{ path: string }> }>;
  obligationAssets?: Array<{ path: string }>;
}
export function unusableVsixFile(path: string): boolean;
export function requiredVsixFiles(ownership: VsixOwnership): string[];
export function qualifyVsixFiles(files: string[], ownership: VsixOwnership, options?: { packed?: boolean }): {
  pass: boolean;
  failures: string[];
  required: string[];
};
