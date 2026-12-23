import { describe, expect, it } from 'vitest'

import { EnvValidationError, parseEnv } from '@/shared/env.schema'

// Fake values for tests only; they are not used anywhere else.
const VALID_URL = 'postgres://wiki:not-a-real-password@127.0.0.1:5432/wiki'
const VALID_SECRET = 'x'.repeat(32)

const validInput = {
  DATABASE_URL: VALID_URL,
  PAYLOAD_SECRET: VALID_SECRET,
  NODE_ENV: 'test',
}

function errorFrom(input: Record<string, string | undefined>): EnvValidationError {
  try {
    parseEnv(input)
  } catch (error) {
    if (error instanceof EnvValidationError) return error
    throw error
  }
  throw new Error('expected parseEnv to throw')
}

describe('parseEnv', () => {
  it('parses valid input and returns only the known variables', () => {
    expect(parseEnv({ ...validInput, UNRELATED: 'ignored' })).toEqual({
      ...validInput,
      LOG_LEVEL: 'info',
    })
  })

  it('defaults LOG_LEVEL to info when it is unset or empty', () => {
    expect(parseEnv(validInput).LOG_LEVEL).toBe('info')
    expect(parseEnv({ ...validInput, LOG_LEVEL: '' }).LOG_LEVEL).toBe('info')
  })

  it.each(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])('accepts LOG_LEVEL=%s', (level) => {
    expect(parseEnv({ ...validInput, LOG_LEVEL: level }).LOG_LEVEL).toBe(level)
  })

  it('accepts the postgresql:// scheme and a secret of exactly 32 characters', () => {
    const env = parseEnv({ ...validInput, DATABASE_URL: 'postgresql://wiki@127.0.0.1/wiki' })
    expect(env.DATABASE_URL.startsWith('postgresql://')).toBe(true)
    expect(env.PAYLOAD_SECRET).toHaveLength(32)
  })

  it('defaults NODE_ENV to development when the key is absent from the input', () => {
    const { NODE_ENV: _omitted, ...withoutNodeEnv } = validInput
    expect('NODE_ENV' in withoutNodeEnv).toBe(false)
    expect(parseEnv(withoutNodeEnv).NODE_ENV).toBe('development')
  })

  it('defaults NODE_ENV to development when it is unset or empty', () => {
    expect(parseEnv({ ...validInput, NODE_ENV: undefined }).NODE_ENV).toBe('development')
    expect(parseEnv({ ...validInput, NODE_ENV: '' }).NODE_ENV).toBe('development')
  })

  it.each([
    ['DATABASE_URL', 'is required', { ...validInput, DATABASE_URL: undefined }],
    ['DATABASE_URL', 'is required', { ...validInput, DATABASE_URL: '' }],
    ['PAYLOAD_SECRET', 'is required', { ...validInput, PAYLOAD_SECRET: undefined }],
    ['PAYLOAD_SECRET', 'is required', { ...validInput, PAYLOAD_SECRET: '' }],
  ])('fails when %s is missing (%s)', (variable, reason, input) => {
    const error = errorFrom(input)
    expect(error.message).toContain(`${variable}: ${reason}`)
    expect(error.variables).toEqual([variable])
  })

  // Each case passes a distinctive value and asserts it never appears in the error.
  it.each([
    ['PAYLOAD_SECRET', 'must be at least 32 characters', 'leak-check-secret-0123456789abc'],
    [
      'DATABASE_URL',
      'must start with postgres:// or postgresql://',
      'mysql://admin:leak-check-password@db.internal:3306/wiki',
    ],
    ['NODE_ENV', 'must be development, test or production', 'leak-check-staging'],
    ['LOG_LEVEL', 'must be fatal, error, warn, info, debug or trace', 'leak-check-verbose'],
  ])('fails for an invalid %s without printing the value', (variable, reason, value) => {
    expect(variable !== 'PAYLOAD_SECRET' || value.length === 31).toBe(true)

    const error = errorFrom({ ...validInput, [variable]: value })

    expect(error.message).toContain(`${variable}: ${reason}`)
    expect(error.message).not.toContain(value)
    expect(error.message).not.toContain('leak-check')
    expect(error.variables).toEqual([variable])
  })

  it('lists every invalid variable in one error', () => {
    const error = errorFrom({ DATABASE_URL: 'mysql://leak-check@db/wiki', PAYLOAD_SECRET: 'short' })

    expect(error.variables).toEqual(['DATABASE_URL', 'PAYLOAD_SECRET'])
    expect(error.message).not.toContain('leak-check')
    expect(error.message).not.toContain('short')
    expect(error.cause).toBeUndefined()
  })
})
