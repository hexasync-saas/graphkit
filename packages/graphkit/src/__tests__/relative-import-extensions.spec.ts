import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * F40 guard. `dist` is loaded by Node ESM, which resolves relative specifiers literally: `./layout-force-spatial`
 * has no file, `./layout-force-spatial.js` does. Specs import `src` through Vite resolution, which adds the
 * extension, so `server-host.spec.ts` passed with the bug. This spec reads the source text instead.
 * The TypeScript 7 package has no JS compiler API, so a nodenext program check cannot run in-process.
 */
const srcRoot = fileURLToPath(new URL('..', import.meta.url));
const specifier = /(?:\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]*)\1/g;

export function extensionlessRelativeImports(text: string): string[] {
  return [...text.matchAll(specifier)].map(match => match[2]).filter(path => !path.endsWith('.js'));
}

function sourceFiles(): string[] {
  const found: string[] = []; const queue = [srcRoot];
  while (queue.length) {
    const dir = queue.pop()!;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== '__tests__') queue.push(path); }
      else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) found.push(path);
    }
  }
  return found;
}

describe('relative import extensions in shipped source', () => {
  it('recognises every relative specifier form and rejects a missing .js', () => {
    expect(extensionlessRelativeImports([
      "import { a } from './a';", "export * from '../b';", "import './c';", "const d = await import('./d');",
      "import type { E } from\n  './e';", "export { f } from './f.js';", "import g from 'pkg';",
    ].join('\n'))).toEqual(['./a', '../b', './c', './d', './e']);
  });
  it('gives every relative import and export in src a .js extension (Node ESM on dist)', () => {
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.flatMap(file => extensionlessRelativeImports(readFileSync(file, 'utf8')).map(path => `${relative(srcRoot, file)}: ${path}`));
    expect(offenders).toEqual([]);
  });
});
