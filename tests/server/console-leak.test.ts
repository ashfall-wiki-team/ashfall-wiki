import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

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

describe('startup fails', () => {
  const DATABASE_URL = `postgres://${CANARIES.user}:${CANARIES.password}@${CANARIES.host}:5432/wiki`
  let server: TestServer | undefined
  afterEach(() => server?.stop())

  const output = (running: TestServer) => running.stdout() + running.stderr()

  it('exits and names the invalid variables without their values', async () => {
    server = await startServer(DATABASE_URL.replace('postgres:', 'mysql:'), {
      payloadSecret: CANARIES.payloadSecret,
    })
    expect(await server.exitCode()).toBe(1)
    expect(output(server).includes('- DATABASE_URL: must start with')).toBe(true)
    expect(output(server).includes('- PAYLOAD_SECRET: must be at least')).toBe(true)
    expect(leaksIn(output(server))).toEqual([])
  })

  // A host that runs the build output without next.config.ts relies on the hook's own check.
  it.each([
    ['the environment is invalid', 'env', '- PAYLOAD_SECRET: must be at least'],
    ['the console cannot be wrapped', 'console', 'The console scrubber could not be installed'],
  ] as const)('serves no route when %s in the startup hook', async (_name, breakHook, printed) => {
    server = await startServer(DATABASE_URL, { breakHook })
    for (const pathname of ['/', '/admin', '/api/users', '/api/health']) {
      // If the hook had passed, /api/health would answer 503 here, never 500.
      expect(await server.request(pathname)).toBe(500)
    }
    expect(leaksIn(output(server))).toEqual([])
    expect(output(server).includes(printed)).toBe(true)
  })
})
