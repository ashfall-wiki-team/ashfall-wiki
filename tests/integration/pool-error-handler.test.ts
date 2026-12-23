import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest'

import { assertTestDatabase } from './test-database'

// The real logger factory and secrets, writing to memory instead of stdout. The Payload
// config imports the same module, so the pool handler and Payload log into `captured`.
const { captured } = vi.hoisted(() => ({ captured: [] as string[] }))
vi.mock('@/shared/logger', async () => {
  const { createLogger, knownSecrets } =
    await vi.importActual<typeof import('@/shared/create-logger')>('@/shared/create-logger')
  const { env } = await vi.importActual<typeof import('@/shared/env')>('@/shared/env')
  return {
    logger: createLogger({
      level: 'info',
      mode: env.NODE_ENV,
      secrets: knownSecrets(env.DATABASE_URL, env.PAYLOAD_SECRET),
      destination: { write: (line: string) => void captured.push(line) },
    }),
  }
})

const POOL_ERROR_MESSAGE = 'postgres pool lost an idle connection'

const reachable = inject('postgresReachable')
const suiteName = reachable
  ? 'pool error handler'
  : 'pool error handler (skipped: local Postgres is not reachable; start it with `docker compose up -d`)'

describe.skipIf(!reachable)(suiteName, () => {
  let payload: Payload | undefined

  beforeAll(async () => {
    // Checks the value the config will actually use, before anything connects.
    const { env } = await import('@/shared/env')
    assertTestDatabase(env.DATABASE_URL)
    const { getPayload } = await import('payload')
    const { default: config } = await import('@payload-config')
    payload = await getPayload({ config })
    assertTestDatabase(payload.db.poolOptions.connectionString ?? '')
  })

  afterAll(async () => {
    await payload?.destroy()
  })

  it('logs a dropped idle connection in the redacted format and keeps the process alive', async () => {
    if (!payload) throw new Error('Payload did not start')
    const { pool } = payload.db

    // Two clients at once, so the victim and the one that terminates it are different.
    const victim = await pool.connect()
    const killer = await pool.connect()
    const { rows } = await victim.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    victim.release()
    captured.length = 0

    // Like a server restart for that one connection: Postgres sends 57P01 and closes it.
    await killer.query('SELECT pg_terminate_backend($1)', [rows[0]?.pid])
    killer.release()

    const findLine = () =>
      captured
        .map((line) => JSON.parse(line) as Record<string, unknown>)
        .find((record) => record.msg === POOL_ERROR_MESSAGE)
    await vi.waitFor(() => expect(findLine()).toBeDefined(), { timeout: 2000 })

    expect(findLine()).toMatchObject({
      level: 50,
      err: { name: 'error', code: '57P01' },
      msg: POOL_ERROR_MESSAGE,
    })

    const url = new URL(process.env.DATABASE_URL ?? '')
    const output = captured.join('')
    for (const value of [url.toString(), url.password, decodeURIComponent(url.password)]) {
      if (value) expect(output).not.toContain(value)
    }
    expect(output).not.toContain(url.hostname)

    // An unhandled pool error would be an uncaught exception, which fails the Vitest run;
    // the pool must also keep serving queries on its remaining connections.
    await expect(pool.query('SELECT 1 AS ok')).resolves.toMatchObject({ rows: [{ ok: 1 }] })
  })
})
