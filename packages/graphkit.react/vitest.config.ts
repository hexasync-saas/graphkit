import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The binding specs run against the graphkit source, the same module the shared renderer conformance suite
// (packages/graphkit/src/__tests__/renderer-conformance.ts) imports, so one canvas instance is under test and no
// build is needed first. This project runs on React 19; vitest.react18.config.ts runs the same specs on React 18.
const core = (path: string) => fileURLToPath(new URL(`../graphkit/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [{ find: /^@beehexa\/graphkit$/, replacement: core('src/index.ts') }],
  },
  test: {
    name: 'graphkit.react (React 19)',
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['src/**/*.spec.{ts,tsx}'],
    environment: 'jsdom',
    env: { GRAPHKIT_EXPECTED_REACT_MAJOR: '19' },
  },
});
