import 'dotenv/config'

import type { TestProject } from 'vitest/node'

import { assertTestDatabase, isReachable, toTestDatabaseUrl } from './test-database'

declare module 'vitest' {
  export interface ProvidedContext {
    postgresReachable: boolean
  }
}

/**
 * Prepares the integration database once per run. Payload's Postgres adapter creates the
 * database when it does not exist and pushes the dev schema into it, so starting Payload
 * once against ashfall_test is enough. Nothing here drops, truncates or opens the
 * development database.
 */
export default async function setup(project: TestProject): Promise<void> {
  const sourceUrl = process.env.DATABASE_URL
  if (!sourceUrl) throw new Error('DATABASE_URL is not set; see .env.example.')

  const testUrl = toTestDatabaseUrl(sourceUrl)
  assertTestDatabase(testUrl)

  const reachable = await isReachable(testUrl)
  project.provide('postgresReachable', reachable)
  if (!reachable) {
    // The default reporter hides skipped suite names, so the reason is printed once here.
    console.warn(
      'Integration tests skipped: local Postgres is not reachable; start it with `docker compose up -d`.',
    )
    return
  }

  // Set before the config is imported: src/shared/env.ts reads it once at import time.
  process.env.DATABASE_URL = testUrl
  // Checks the value the config will actually use, before anything connects.
  const { env } = await import('@/shared/env')
  assertTestDatabase(env.DATABASE_URL)
  const { getPayload } = await import('payload')
  const { default: config } = await import('@payload-config')
  const payload = await getPayload({ config })
  assertTestDatabase(payload.db.poolOptions.connectionString ?? '')
  await payload.destroy()
}
