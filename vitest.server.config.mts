import { defineConfig } from 'vitest/config'

// Separate from vitest.config.mts because these tests need a production build first, so
// `pnpm test` must not pick them up.
export default defineConfig({
  test: {
    name: 'server',
    environment: 'node',
    include: ['tests/server/**/*.test.ts'],
    setupFiles: ['dotenv/config'],
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
})
