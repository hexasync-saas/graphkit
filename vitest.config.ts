import { defineConfig } from 'vitest/config';

// One vitest project per package, plus the playground example. Each package's own `vitest.config.ts`
// declares its name, test files and environment. The React binding has a second project that runs its specs on
// React 18 (AD-3: the React binding is tested on React 18 and 19).
export default defineConfig({
  test: {
    projects: ['packages/*', 'packages/graphkit.react/vitest.react18.config.ts', 'examples/playground'],
  },
});
