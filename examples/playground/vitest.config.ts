import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The playground specs exercise the graphkit source, so a change in packages/graphkit/src is tested
// without a build. The specs and the browser runners resolve paths from the repository root.
const core = (path: string) => fileURLToPath(new URL(`../../packages/graphkit/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@beehexa\/graphkit\/theme\.css$/, replacement: core('styles/theme.css') },
      { find: /^@beehexa\/graphkit\/whiteboard-geometry-worker$/, replacement: core('src/whiteboard-geometry-worker.ts') },
      { find: /^@beehexa\/graphkit$/, replacement: core('src/index.ts') },
    ],
  },
  test: {
    name: 'playground',
    root: fileURLToPath(new URL('.', import.meta.url)),
    include: ['src/**/*.spec.ts'],
  },
});
