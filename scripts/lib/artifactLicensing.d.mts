import type { ShippedPackage } from './shippedSet.mjs';
import type { Metafile } from 'esbuild';

export interface LicenceText { path: string; sha256: string; text: string }
export interface DependencyNotice {
  name: string; version: string; spdx: string; election?: string;
  licenses: LicenceText[]; notices: LicenceText[];
}
export interface ObligationAsset { path: string; owner: string; role: string; bytes: number; sha256: string }
export interface SourceMember { name: string; size: number; sha256: string }
export interface CorrespondingSource {
  version: string; archive: string; sha256: string; bytes: number;
  revisions: Record<string, string>; inputRecords: { owner: string; url: string; sha256: string; bytes: number }[];
  releaseEvidence: string; sourceComposition: string; sourceRights: string;
  distributedFiles: { path: string; sha256: string }[]; members: SourceMember[];
  coveredOutputs: string[]; coveredFiles: string[]; modifications: string;
}
export interface LicensingAssets {
  notices: { schemaVersion: number; artifact: string; derivation: string; packageCount: number; spdxTotals: Record<string, number>; prohibitedLicences: string[]; packages: DependencyNotice[] };
  sources: CorrespondingSource[]; assets: string[]; inventory: ObligationAsset[];
  embeddedMcp?: LicensingAssets;
}
export interface LicensingQualification { artifact: string; packageCount: number; spdxTotals: Record<string, number>; failures: string[]; pass: boolean }
export declare function hash(bytes: Uint8Array): string;
export declare function regularFiles(root: string): Promise<string[]>;
export declare function derivePackageLicensing(packageRoot: string): Promise<{ shipped: Map<string, ShippedPackage>; graphs: { role: string; metafile: Metafile }[]; unresolved: unknown[] }>;
export declare function dependencyNotices(shipped: Map<string, Pick<ShippedPackage, 'name' | 'version'>>): Promise<DependencyNotice[]>;
export declare function generateLicensing(options: { artifactRoot: string; artifact: string; shipped: Map<string, ShippedPackage>; sourceRoot: string }): Promise<LicensingAssets>;
export declare function qualifyLicensing(options: { artifactRoot: string; artifact: string; expected: LicensingAssets; commercialText?: Buffer; licenseFile?: string }): Promise<LicensingQualification>;
