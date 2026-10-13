import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const classes = new Set(['stable', 'experimental', 'deprecated', 'internal']);

/** The manifest owns declarations; exports never classify themselves automatically. */
export function assertDesignerApiStability(manifest) {
  const entries = manifest.exports;
  const declared = manifest.workflowDesignerApiStability;
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
    throw new Error(`${manifest.name}: explicit export entries required for stability review`);
  }
  for (const entry of Object.keys(entries)) {
    if (!Object.hasOwn(declared ?? {}, entry)) throw new Error(`${manifest.name} ${entry}: missing API stability class`);
    if (!classes.has(declared[entry])) throw new Error(`${manifest.name} ${entry}: invalid API stability class ${declared[entry]}`);
    if (entry.includes('*')) throw new Error(`${manifest.name} ${entry}: wildcard exports cannot enumerate public entries`);
  }
  for (const entry of Object.keys(declared ?? {})) {
    if (!Object.hasOwn(entries, entry)) throw new Error(`${manifest.name} ${entry}: stability declaration has no export`);
  }
  return declared;
}

export function checkDesignerApiStability(root) {
  let count = 0;
  for (const directory of readdirSync(join(root, 'packages'))) {
    if (!directory.startsWith('workflow-designer-')) continue;
    const manifest = JSON.parse(readFileSync(join(root, 'packages', directory, 'package.json'), 'utf8'));
    count += Object.keys(assertDesignerApiStability(manifest)).length;
  }
  return count;
}
