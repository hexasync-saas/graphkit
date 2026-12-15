import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The React binding specs on React 18 (AD-3). React 18 is installed beside React 19 as the `react-18` and
// `react-dom-18` aliases. Vite resolves the specs' and the binding's `react` and `react-dom` imports to them, and
// test/react18.setup.ts does the same for the `require` calls inside React itself (react-dom requires `react` and
// `react-dom` by name), so no React 19 module is loaded.
const core = (path: string) => fileURLToPath(new URL(`../graphkit/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@beehexa\/graphkit$/, replacement: core('src/index.ts') },
      { find: /^react(-dom)?(\/.*)?$/, replacement: 'react$1-18$2' },
    ],
  },
  test: {
    name: 'graphkit.react (React 18)',
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['src/**/*.spec.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['./test/react18.setup.ts'],
    env: { GRAPHKIT_EXPECTED_REACT_MAJOR: '18' },
  },
});
