import { defineConfig } from 'vitest/config';

/**
 * Generated apps own only `tests/**`. Vendored first-party packages ship their own
 * monorepo tests; they are not part of the generated app's acceptance surface.
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    environment: 'node',
    passWithNoTests: false,
  },
});
