import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    // Integration tests init git repos and spawn child processes.
    testTimeout: 30_000,
  },
});
