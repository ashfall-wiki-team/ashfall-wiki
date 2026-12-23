import type { DestinationStream } from 'pino'
import { describe, expect, it } from 'vitest'

import {
  createLogger,
  createScrubber,
  knownSecrets,
  REDACTED,
  type LoggerMode,
} from '@/shared/create-logger'

// Fake values for tests only. Each contains "leak-check" so a single search catches any leak.
const FAKE_PASSWORD = 'leak-check-pass%2Fword'
const FAKE_PASSWORD_DECODED = 'leak-check-pass/word'
const FAKE_HOST = 'db.leak-check.internal'
const FAKE_URL = `postgres://wiki:${FAKE_PASSWORD}@${FAKE_HOST}:5432/wiki`
const FAKE_SECRET = 'leak-check-payload-secret-0123456789'
const OTHER_URL = 'postgresql://someone:leak-check-other@10.0.0.9:6543/other'

function capture(mode: LoggerMode = 'production') {
  const lines: string[] = []
  const destination: DestinationStream = { write: (line: string) => void lines.push(line) }
  const logger = createLogger({
    level: 'trace',
    mode,
    secrets: knownSecrets(FAKE_URL, FAKE_SECRET),
    destination,
  })
  const output = () => lines.join('')
  const records = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>)
  return { logger, output, records }
}

class FakeDriverError extends Error {
  readonly code = 'ECONNREFUSED'
  readonly address = FAKE_HOST
  readonly connectionString = FAKE_URL

  constructor() {
    super(`connect ECONNREFUSED ${FAKE_HOST}:5432 using ${FAKE_URL} and ${OTHER_URL}`)
    this.name = 'FakeDriverError'
  }
}

const REDACTED_KEYS = [
  'password',
  'token',
  'secret',
  'authorization',
  'cookie',
  'email',
  'connectionString',
  'DATABASE_URL',
  'PAYLOAD_SECRET',
  'passwd',
  'apikey',
  'api_key',
  // Keys that only contain a sensitive word.
  'accessToken',
  'refreshToken',
  'resetPasswordToken',
  'apiKey',
  'x-api-key',
  'set-cookie',
  'newPassword',
]

describe('createLogger redaction', () => {
  it('redacts ordinary keys that contain a sensitive word (accepted over-redaction)', () => {
    const { logger, records } = capture()
    logger.info({ tokenCount: 3 })
    expect(records()[0]).toMatchObject({ tokenCount: REDACTED })
  })

  it('matches email exactly, so keys that only contain it stay readable', () => {
    const { logger, records } = capture()
    logger.info({ Email: 'leak-check@example.test', emailVerified: true })
    expect(records()[0]).toMatchObject({ Email: REDACTED, emailVerified: true })
  })

  it.each(REDACTED_KEYS)('redacts %s at the top level, nested and inside arrays', (key) => {
    const { logger, output, records } = capture()
    const value = `leak-check-value-of-${key}`

    logger.info({ [key]: value, a: { b: { c: { [key]: value } } }, list: [{ [key]: value }] })

    const [record] = records()
    expect(record?.[key]).toBe(REDACTED)
    expect(record?.a).toEqual({ b: { c: { [key]: REDACTED } } })
    expect(record?.list).toEqual([{ [key]: REDACTED }])
    expect(output()).not.toContain(value)
  })

  it('matches keys case-insensitively and keeps ordinary fields', () => {
    const { logger, output, records } = capture()
    logger.info({ headers: { Authorization: 'Bearer leak-check' }, route: '/api/health' })
    expect(records()[0]).toMatchObject({
      headers: { Authorization: REDACTED },
      route: '/api/health',
    })
    expect(output()).not.toContain('leak-check')
  })

  it('redacts child and grandchild logger bindings', () => {
    const { logger, output, records } = capture()
    const child = logger.child({ token: 'leak-check-token', requestId: 'r1' })
    child.info('hello')
    child.child({ nested: { cookie: 'leak-check-cookie' }, note: FAKE_URL }).info('again')
    expect(records()[0]).toMatchObject({ token: REDACTED, requestId: 'r1', msg: 'hello' })
    expect(records()[1]).toMatchObject({ nested: { cookie: REDACTED }, note: REDACTED })
    expect(output()).not.toContain('leak-check')
  })

  it('scrubs known secrets and connection strings from messages and interpolation values', () => {
    const { logger, output } = capture()
    logger.info({ note: `host ${FAKE_HOST}` }, `secret ${FAKE_SECRET} at %s`, OTHER_URL)
    expect(output()).toContain(REDACTED)
    expect(output()).not.toContain('leak-check')
  })

  it('drops pid and the machine hostname from every line', () => {
    const { logger, records } = capture()
    logger.info('hello')
    expect(records()[0]).not.toHaveProperty('pid')
    expect(records()[0]).not.toHaveProperty('hostname')
  })

  it('survives circular references and very deep objects', () => {
    const { logger, records } = capture()
    const circular: Record<string, unknown> = { name: 'loop' }
    circular.self = circular
    let deep: Record<string, unknown> = { leaf: true }
    for (let i = 0; i < 20; i += 1) deep = { deep }

    logger.info({ circular, deep, shared: [circular, circular] })

    expect(records()[0]).toMatchObject({ circular: { name: 'loop', self: '[Circular]' } })
    expect(JSON.stringify(records()[0])).toContain('[Truncated]')
  })
})

describe('createLogger errors in production', () => {
  it('logs only the name and code of an error passed under a key', () => {
    const { logger, output, records } = capture('production')
    logger.error({ err: new FakeDriverError() }, 'database down')
    expect(records()[0]).toMatchObject({
      err: { name: 'FakeDriverError', code: 'ECONNREFUSED' },
      msg: 'database down',
    })
    expect(records()[0]?.err).not.toHaveProperty('message')
    expect(output()).not.toContain('leak-check')
    expect(output()).not.toContain('ECONNREFUSED db.')
  })

  it('logs an error passed on its own with its name as the message', () => {
    const { logger, output, records } = capture('production')
    logger.error(new FakeDriverError())
    expect(records()[0]).toMatchObject({ err: { name: 'FakeDriverError' }, msg: 'FakeDriverError' })
    expect(output()).not.toContain('leak-check')
  })

  it('reduces errors found anywhere in the object, including numeric codes', () => {
    const { logger, output, records } = capture('production')
    const numeric = Object.assign(new Error(`failed for ${FAKE_URL}`), { code: 57 })
    logger.warn({ context: { attempts: [new FakeDriverError(), numeric] } })
    expect(records()[0]).toMatchObject({
      context: {
        attempts: [
          { name: 'FakeDriverError', code: 'ECONNREFUSED' },
          { name: 'Error', code: 57 },
        ],
      },
    })
    expect(output()).not.toContain('leak-check')
  })
})

describe.each(['development', 'test'] as const)('createLogger errors in %s', (mode) => {
  it('keeps the message but removes secrets and connection strings from it', () => {
    const { logger, output, records } = capture(mode)
    logger.error({ err: new FakeDriverError() }, 'database down')

    const err = records()[0]?.err as Record<string, unknown>
    expect(err).toMatchObject({ name: 'FakeDriverError', code: 'ECONNREFUSED' })
    expect(err.message).toBe(
      `connect ECONNREFUSED ${REDACTED}:5432 using ${REDACTED} and ${REDACTED}`,
    )
    expect(output()).not.toContain('leak-check')
    expect(output()).not.toContain('postgres')
  })

  it('removes a fake connection string inside an error passed on its own', () => {
    const { logger, output, records } = capture(mode)
    // The pattern runs to the next space or quote, so trailing punctuation goes with it.
    logger.error(new Error(`cannot reach ${OTHER_URL} (giving up)`))
    expect(records()[0]).toMatchObject({
      err: { name: 'Error', message: `cannot reach ${REDACTED} (giving up)` },
      msg: `cannot reach ${REDACTED} (giving up)`,
    })
    expect(output()).not.toContain('leak-check')
  })
})

describe('knownSecrets and createScrubber', () => {
  it('lists the URL, the raw and decoded password, the hostname and the Payload secret', () => {
    expect(knownSecrets(FAKE_URL, FAKE_SECRET)).toEqual(
      expect.arrayContaining([
        FAKE_URL,
        FAKE_PASSWORD,
        FAKE_PASSWORD_DECODED,
        FAKE_HOST,
        FAKE_SECRET,
      ]),
    )
  })

  it('keeps the whole URL and secret when the URL cannot be parsed', () => {
    expect(knownSecrets('postgres://[bad', FAKE_SECRET)).toEqual(['postgres://[bad', FAKE_SECRET])
  })

  it('keeps the raw password and hostname when the password cannot be decoded', () => {
    const url = 'postgres://wiki:leak%zz@db.example:5432/wiki'
    expect(knownSecrets(url, FAKE_SECRET)).toEqual([url, FAKE_SECRET, 'leak%zz', 'db.example'])
  })

  it('ignores very short values so ordinary words survive', () => {
    const scrub = createScrubber(['abc', '', 'leak-check-long'])
    expect(scrub('abc leak-check-long')).toBe(`abc ${REDACTED}`)
  })

  it('removes every postgres connection string, whatever the scheme case', () => {
    const scrub = createScrubber([])
    expect(scrub(`a "${OTHER_URL}" b POSTGRES://x:y@h/db`)).toBe(`a "${REDACTED}" b ${REDACTED}`)
  })
})
