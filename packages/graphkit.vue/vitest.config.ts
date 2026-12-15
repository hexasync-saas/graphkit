import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The binding specs run against the graphkit source, the same module the shared renderer conformance suite
// (packages/graphkit/src/__tests__/renderer-conformance.ts) imports, so one canvas instance is under test and no
// build is needed first.
const core = (path: string) => fileURLToPath(new URL(`../graphkit/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@beehexa\/graphkit$/, replacement: core('src/index.ts') },
    ],
  },
  test: {
    name: 'graphkit.vue',
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['src/**/*.spec.ts'],
    environment: 'jsdom',
  },
});
