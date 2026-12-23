import { defineConfig } from 'vitest/config'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    // The integration folder may be empty until P1.x adds tests.
    passWithNoTests: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          environment: 'node',
          include: ['tests/integration/**/*.test.ts'],
          // Loads the local .env and points DATABASE_URL at ashfall_test; unit tests stay
          // independent of the environment.
          setupFiles: ['./vitest.setup.ts'],
          // Creates ashfall_test when missing, or marks the run as having no database.
          globalSetup: ['./tests/integration/global-setup.ts'],
          // Payload's first start in a run compiles the schema and can take a while.
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
