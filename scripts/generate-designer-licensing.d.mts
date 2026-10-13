import type { LicensingAssets } from './lib/artifactLicensing.mjs';
export declare function generatePackageLicensing(packageRoot: string): Promise<LicensingAssets>;
export declare function generateRootLicensing(): Promise<LicensingAssets>;
