// Setup for the integration project, run in each test worker before any test file loads.
import 'dotenv/config'

import { assertTestDatabase, toTestDatabaseUrl } from './tests/integration/test-database'

// Integration tests use ashfall_test on the same server. Only this process's copy of
// DATABASE_URL changes; .env is untouched, and src/shared/env.ts reads it after this runs.
if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = toTestDatabaseUrl(process.env.DATABASE_URL)
  assertTestDatabase(process.env.DATABASE_URL)
}
