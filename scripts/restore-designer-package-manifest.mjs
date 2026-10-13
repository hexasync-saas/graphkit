import { restoreNpmConsumerManifest } from './lib/packedDesignerManifest.mjs';
await restoreNpmConsumerManifest(process.cwd(), { recover: process.argv.includes('--recover') });
