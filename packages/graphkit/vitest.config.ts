import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'graphkit',
    include: ['src/**/*.spec.ts'],
  },
});
