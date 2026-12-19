import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'graphkit',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['./src/__tests__/jsdom-pointer-capture.setup.ts'],
    // jsdom resolves the full CSS cascade: each computed style holds several hundred longhands, and a PNG export
    // copies the computed style of every element and pseudo-element. Export specs take several seconds there.
    testTimeout: 30_000,
  },
});
