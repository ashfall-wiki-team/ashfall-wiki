/** The public health response. It never carries error details, versions or hostnames. */
export interface HealthReport {
  status: 'ok' | 'error'
  db: 'ok' | 'error'
}

/** Why the check failed, for the server log only. */
export type HealthFailure = { reason: 'timeout' } | { reason: 'error'; error: unknown }

export interface HealthResult {
  report: HealthReport
  failure?: HealthFailure
}

// Leaves headroom under the 3-second limit for routing and serialization.
export const HEALTH_TIMEOUT_MS = 2500

const HEALTHY: HealthReport = { status: 'ok', db: 'ok' }
const UNHEALTHY: HealthReport = { status: 'error', db: 'error' }

/** Runs the database probe and gives up after `timeoutMs`. Never throws. */
export async function checkHealth(
  probeDatabase: () => Promise<void>,
  timeoutMs: number = HEALTH_TIMEOUT_MS,
): Promise<HealthResult> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
  })
  // Settles either way, so a probe that fails after the timeout is not an unhandled rejection.
  const attempt = Promise.resolve()
    .then(probeDatabase)
    .then(
      () => 'ok' as const,
      (error: unknown) => ({ error }),
    )

  try {
    const outcome = await Promise.race([attempt, timeout])
    if (outcome === 'ok') return { report: HEALTHY }
    if (outcome === 'timeout') return { report: UNHEALTHY, failure: { reason: 'timeout' } }
    return { report: UNHEALTHY, failure: { reason: 'error', error: outcome.error } }
  } finally {
    clearTimeout(timer)
  }
}
