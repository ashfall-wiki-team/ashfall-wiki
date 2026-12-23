import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { startServer, type TestServer } from './start-server'

// Unique fake values, so any match in the output is a leak.
const CANARIES = {
  host: 'leakcanary-db.invalid',
  user: 'leakcanary_user',
  password: 'leakcanary_password',
  payloadSecret: 'leakcanary-payload-secret',
}

/** Names of the leaked values. The output itself is never put in an assertion message. */
const leaksIn = (output: string) =>
  Object.entries(CANARIES)
    .filter(([, value]) => output.includes(value))
    .map(([name]) => name)

const isLoggerLine = (line: string) => line.startsWith('{"level":')
const loggerLines = (server: TestServer) =>
  server.stdout().split('\n').filter(isLoggerLine).join('\n')
const consoleLines = (server: TestServer) =>
  [server.stdout(), server.stderr()]
    .flatMap((output) => output.split('\n'))
    .filter((line) => !isLoggerLine(line))
    .join('\n')

async function requestFailingRoutes(server: TestServer) {
  // A page error is printed by Next.js, an API route error by Payload.
  expect(await server.request('/admin')).toBe(500)
  expect(await server.request('/api/users')).toBe(500)
  await vi.waitFor(() => expect(consoleLines(server).includes('digest')).toBe(true))
}

describe('database host cannot be resolved', () => {
  let server: TestServer

  beforeAll(async () => {
    server = await startServer(
      `postgres://${CANARIES.user}:${CANARIES.password}@${CANARIES.host}:5432/wiki`,
    )
    await requestFailingRoutes(server)
  })
  afterAll(() => server?.stop())

  it('fails for the expected reason', () => {
    expect(loggerLines(server).includes('ENOTFOUND')).toBe(true)
  })

  it('prints no canary to stdout', () => {
    expect(leaksIn(server.stdout())).toEqual([])
  })

  it('prints no canary to stderr', () => {
    expect(leaksIn(server.stderr())).toEqual([])
  })

  it.each([
    ['unhandled rejection', 'SIGUSR2', 'unhandledRejection: Error'],
    ['uncaught exception', 'SIGHUP', 'uncaughtException:  Error'],
  ] as const)('prints an %s without a canary and keeps running', async (_kind, signal, printed) => {
    const before = consoleLines(server).length
    server.signal(signal)
    await vi.waitFor(() => expect(consoleLines(server).slice(before).includes(printed)).toBe(true))

    expect(leaksIn(server.stdout() + server.stderr())).toEqual([])
    expect(server.isRunning()).toBe(true)
  })
})

describe('database rejects the password', () => {
  let server: TestServer

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL
    if (!databaseUrl) throw new Error('DATABASE_URL must point at a running Postgres.')
    // Same server, but a role that does not exist: Postgres reports a failed password.
    const url = new URL(databaseUrl)
    url.username = CANARIES.user
    url.password = CANARIES.password
    server = await startServer(url.toString())
    await requestFailingRoutes(server)
  })
  afterAll(() => server?.stop())

  it('fails for the expected reason', () => {
    expect(loggerLines(server).includes('"code":"28P01"')).toBe(true)
  })

  it('prints no canary through the console', () => {
    expect(leaksIn(consoleLines(server))).toEqual([])
  })

  // TODO(P0.8e): the logger still prints the database user. This fails once that is fixed;
  // then change it to a plain `it`.
  it.fails('prints no canary through the logger', () => {
    expect(leaksIn(loggerLines(server))).toEqual([])
  })
})
