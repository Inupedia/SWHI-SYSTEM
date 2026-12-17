import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [
      ...configDefaults.exclude,
      'tests/e2e/**',
      'tests/app-factory/**',
      '**/*.e2e.spec.ts',
    ],
  },
});
