/**
 * Story 9.3 (FR100, NFR42) - every consumer entry carries only the rendering framework its consumer asked for.
 *
 *   node scripts/check-consumer-entry-frameworks.mjs                    # this checkout's sources (workspace mode)
 *   node scripts/check-consumer-entry-frameworks.mjs --installed <dir>  # a consumer directory into which locally
 *                                                                       # packed tarballs were installed
 *
 * Bundles every public `@beehexa/workflow-designer-*` export entry plus a bare Vue and a bare React application,
 * prints each one's minified production bytes and framework set beside the historical 2.26 MiB / 271 KB
 * evidence, and exits non-zero naming every entry, owner, runtime and import chain that departs from the argued
 * set. Bytes are evidence, never a cap.
 */
import { resolve } from 'node:path';
import { argv, cwd, exit } from 'node:process';
import {
  HISTORICAL_BASELINE,
  consumerEntryFrameworkViolations,
  measureConsumerEntries,
} from './lib/consumerEntryFrameworks.mjs';

const usage = 'Usage: node scripts/check-consumer-entry-frameworks.mjs [--installed <consumer directory>]';

const parseArguments = (args) => {
  if (args.length === 0) return { root: cwd(), mode: 'workspace' };
  if (args.length === 2 && args[0] === '--installed') return { root: resolve(args[1]), mode: 'installed' };
  throw new Error(usage);
};

let options;
try {
  options = parseArguments(argv.slice(2));
} catch (error) {
  console.error(`[consumer-entries] ${error.message}`);
  exit(2);
}

const report = await measureConsumerEntries(options);
const rows = report.measurements.map((measurement) => ({
  entry: measurement.entry,
  bytes: `${(measurement.bytes / 1024).toFixed(1)} KiB`,
  frameworks: measurement.frameworks.length === 0 ? 'none' : measurement.frameworks.join('+'),
  'vs 2.26 MiB barrel': `${((measurement.bytes / HISTORICAL_BASELINE.barrelBytes) * 100).toFixed(1)}%`,
  'vs 271 KB subpath': `${((measurement.bytes / HISTORICAL_BASELINE.subpathBytes) * 100).toFixed(1)}%`,
}));
console.log(`[consumer-entries] ${report.mode} mode, ${report.root}`);
console.table(rows);

const violations = consumerEntryFrameworkViolations(report);
if (violations.length !== 0) {
  console.error(`[consumer-entries] FAIL - ${violations.length} entry/framework departure(s) from the argued set:`);
  for (const violation of violations) console.error(`  - ${violation}`);
  exit(1);
}
console.log(
  `[consumer-entries] OK - all ${report.measurements.length} measured entries carry exactly their argued framework set.`,
);
