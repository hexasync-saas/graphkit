import { defineConfig } from 'vitest/config';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const aliases: { find: RegExp; replacement: string }[] = [
  { find: /^vscode$/, replacement: here('./test/stubs/vscode.ts') },
];
for (const directory of readdirSync(here('./packages'))) {
  const manifest = JSON.parse(readFileSync(here(`./packages/${directory}/package.json`), 'utf8'));
  for (const [key, value] of Object.entries(manifest.exports ?? {})) {
    const target = typeof value === 'string' ? value
      : value !== null && typeof value === 'object' && 'default' in value ? value.default : undefined;
    if (typeof target !== 'string' || !target.startsWith('./dist/') || !target.endsWith('.js')) continue;
    const sourceStem = here(`./packages/${directory}/src/${target.slice(7, -3)}`);
    const source = [`${sourceStem}.ts`, `${sourceStem}.tsx`].find(existsSync);
    if (source) {
      const specifier = `${manifest.name}${key === '.' ? '' : key.slice(1)}`;
      aliases.push({
        find: new RegExp(`^${specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
        replacement: source,
      });
    }
  }
}
export default defineConfig({
  resolve: { alias: aliases, dedupe: ['vue', '@vue-flow/core'] },
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
    projects: [{ extends: true, test: {
      name: 'unit',
      fileParallelism: false,
      include: ['test/**/*.spec.ts', 'packages/*/src/**/*.spec.ts'],
      exclude: ['packages/workflow-designer-mcp/src/__tests__/clientMatrixHost.spec.ts', 'test/story211VisualParityHarness.atdd.spec.ts'],
    } }, { extends: true, test: {
      name: 'visual-browser',
      include: ['test/story211VisualParityHarness.atdd.spec.ts'],
      fileParallelism: false,
    } }],
  },
});
