import { defineProject } from 'vitest/config';

export default defineProject({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globalSetup: './globalSetup.ts',
    name: "database-related tests",
    globals: true,
    maxConcurrency: 99,
    testTimeout: 60_000,
    restoreMocks: true
  }

})