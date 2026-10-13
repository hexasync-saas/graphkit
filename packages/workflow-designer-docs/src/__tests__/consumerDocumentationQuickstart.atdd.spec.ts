import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'vitest';
import { consumerDocumentationBundle } from '../index.js';

const repositoryRoot = fileURLToPath(new URL('../../../../', import.meta.url));

test.each(['quickstart', 'embedding-react', 'embedding-vue', 'embedding-vanilla'])(
  '%s examples typecheck against public APIs and bundle for the browser', documentId => {
    const document = consumerDocumentationBundle.find(entry => entry.id === documentId);
    if (!document) throw new Error(`Missing ${documentId} document.`);
    const units = [...document.content.matchAll(/```(ts|typescript|tsx)\n([\s\S]*?)\n```/g)];
    if (!units.length) throw new Error(`Missing ${documentId} TypeScript example.`);
    for (const [index, unit] of units.entries()) {
      const directory = mkdtempSync(join(repositoryRoot, `.${documentId}-contract-${index}-`));
      try {
        const file = join(directory, unit[1] === 'tsx' ? 'unit.tsx' : 'unit.ts');
        const cssTypes = join(directory, 'styles.d.ts');
        const config = join(directory, 'tsconfig.json');
        writeFileSync(join(directory, 'package.json'), JSON.stringify({ type: 'module' }));
        writeFileSync(file, unit[2]!);
        writeFileSync(cssTypes, "declare module '*.css';\n");
        writeFileSync(config, JSON.stringify({
          compilerOptions: {
            target: 'ES2022', lib: ['ES2022', 'DOM'], module: 'ESNext', moduleResolution: 'Bundler',
            strict: true, noEmit: true, skipLibCheck: true, jsx: 'react-jsx',
          },
          files: [file, cssTypes],
        }));
        execFileSync('yarn', ['tsc', '--project', config], { cwd: repositoryRoot, stdio: 'inherit' });
        execFileSync('yarn', ['esbuild', file, '--bundle', '--platform=browser', '--format=esm',
          `--outfile=${join(directory, 'bundle.js')}`], { cwd: repositoryRoot, stdio: 'inherit' });
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  },
);
