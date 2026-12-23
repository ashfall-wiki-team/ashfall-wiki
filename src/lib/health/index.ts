import config from '@payload-config'
import { getPayload } from 'payload'

import { logger } from '@/shared/logger'

import { checkHealth, type HealthReport } from './check'

export type { HealthReport } from './check'

// Queries the pool directly so a failure reaches only our redacting logger, not Payload's.
async function probeDatabase(): Promise<void> {
  const payload = await getPayload({ config })
  if (payload.db.name !== 'postgres') {
    throw new Error('The health check supports only the Postgres adapter.')
  }
  await payload.db.pool.query('SELECT 1')
}

/** Checks that the app can reach the database; failures are logged without details leaking. */
export async function getHealth(): Promise<HealthReport> {
  const { report, failure } = await checkHealth(probeDatabase)
  if (failure?.reason === 'timeout') {
    logger.warn({ check: 'database' }, 'health check timed out')
  } else if (failure) {
    logger.warn({ check: 'database', err: failure.error }, 'health check failed')
  }
  return report
}
