import { Console } from 'node:console'
import { Writable } from 'node:stream'

import { describe, expect, it, vi } from 'vitest'

import { knownSecrets, REDACTED, type LoggerMode } from '@/shared/create-logger'
import { sanitizeErrorArgs } from '@/shared/sanitize-error-args'
import {
  createConsoleScrubber,
  installConsoleScrubber,
  SCRUBBER_ERROR,
} from '@/shared/scrub-console'

// Fake values for tests only. Each contains "leak-check" so a single search catches any leak.
const FAKE_HOST = 'db.leak-check.internal'
const FAKE_URL = `postgres://wiki:leak-check-password@${FAKE_HOST}:5432/wiki`
const FAKE_SECRET = 'leak-check-payload-secret-0123456789'
const SECRETS = knownSecrets(FAKE_URL, FAKE_SECRET)
// Not a known secret, so only dropping the message can hide it.
const UNKNOWN = 'leak-check-person@example.com'

const scrubber = (mode: LoggerMode = 'production', secrets = SECRETS) =>
  createConsoleScrubber({ mode, secrets })
const format = (...args: unknown[]) => scrubber().format(args)

describe('text', () => {
  it('scrubs secrets in strings, objects and %s placeholders', () => {
    const output = format('to %s', FAKE_URL, { nested: [FAKE_HOST] }, FAKE_SECRET)
    expect(output).not.toContain('leak-check')
    expect(output).toContain(`to ${REDACTED}`)
  })

  it('scrubs a secret that only appears once the arguments are joined', () => {
    const { format: formatJoined } = scrubber('production', ['leak check'])
    expect(formatJoined(['leak', 'check'])).toBe(REDACTED)
  })

  it('scrubs a secret that inspect prints escaped', () => {
    const secret = `leak-check\\quote'"`
    expect(scrubber('production', [secret]).format([{ value: secret }])).not.toContain('leak-check')
  })

  it('formats harmless values like the console does', () => {
    const date = new Date(0)
    expect(format('%d items', 3, { a: [1, null] }, date)).toBe(
      `3 items { a: [ 1, null ] } ${date.toISOString()}`,
    )
    expect(format()).toBe('')
  })
})

describe('errors in production', () => {
  it('keeps the name, code, digest and stack frames only', () => {
    const error = Object.assign(new TypeError(`cannot reach ${UNKNOWN}`), {
      code: 'ENOTFOUND',
      digest: '123',
      params: [UNKNOWN],
    })
    const [header, ...frames] = format(error).split('\n')
    expect(header).toBe('TypeError code=ENOTFOUND digest=123')
    expect(frames.length).toBeGreaterThan(0)
    expect(frames.every((line) => /^ {4}at /.test(line))).toBe(true)
  })

  it('drops message lines that look like stack frames', () => {
    expect(format(new Error(`first\n    at ${UNKNOWN}\nlast`))).not.toContain('leak-check')
  })

  it.each([
    ['is not a frame', `    at ${UNKNOWN}`],
    ['has no location', `    at connect (${UNKNOWN})`],
    ['names a database address', `    at connect (leak-check.internal:5432:1)`],
    ['copies a frame', `    at leak-check (/app/server.js:1:2)`],
  ])('drops an old message line that %s, when the message changed later', (_name, line) => {
    const error = new Error(`first\n${line}\nlast`)
    // V8 writes the message into the stack on first read, and never updates it afterwards.
    expect(error.stack).toContain(line)
    error.message = 'changed after the stack was captured'
    const output = format(error)
    expect(output).not.toContain('leak-check')
    expect(output).toMatch(/\n {4}at .*scrub-console\.test\.ts/)
  })

  it('keeps every kind of real V8 frame', () => {
    const frames = [
      'at connect (/app/[root-of-the-server]__0x._.js:1:1770)',
      'at async HomePage (/app/src/app/(frontend)/page.tsx:13:19)',
      'at new Pool (file:///app/pool.js:1:2)',
      'at Object.connect [as init] (node:internal/net:1:2)',
      'at Object.<anonymous> (C:\\app\\server.js:1:2)',
      'at /app/my folder/chunk.js:190:916',
      'at async file:///app/server.js:1:2',
      'at Array.map (<anonymous>)',
      'at <anonymous>',
      'at Array.forEach (native)',
      'at async Promise.all (index 0)',
      'at eval (eval at run (/app/a.js:1:2), <anonymous>:3:4)',
    ].map((frame) => `    ${frame}`)
    const error = new Error('x')
    error.stack = ['Error: x', ...frames].join('\n')
    expect(format(error).split('\n').slice(1)).toEqual(frames)
  })

  it('does not walk binary data', () => {
    const ownKeys = vi.spyOn(Reflect, 'ownKeys')
    const views = [Buffer.from('ab'), new Uint8Array(2), new DataView(new ArrayBuffer(2))]
    const result = sanitizeErrorArgs(views)
    const calls = ownKeys.mock.calls.length
    ownKeys.mockRestore()
    expect(calls).toBe(0)
    expect(result).toEqual(views)
  })

  const wrap: Array<[string, (error: Error) => unknown[]]> = [
    ['a second argument', (error) => ['failed:', error]],
    ['a %s placeholder', (error) => ['failed: %s', error]],
    ['a %o placeholder', (error) => ['failed: %o', error]],
    ['a %j placeholder', (error) => ['failed: %j', { error }]],
    ['an object', (error) => [{ error }]],
    ['an array', (error) => [[error]]],
    ['a map', (error) => [new Map([['error', error]])]],
    ['a set', (error) => [new Set([error])]],
    ['a symbol key', (error) => [{ [Symbol('error')]: error }]],
    ['a cause', (error) => [new Error('outer', { cause: error })]],
    ['a non-error cause', (error) => [new Error('outer', { cause: error.message })]],
    ['an AggregateError', (error) => [new AggregateError([error], 'outer')]],
    ['a plain copy', (error) => [{ message: error.message, stack: error.stack }]],
    ['a rejected promise', (error) => [rejected(error)]],
  ]
  function rejected(error: Error) {
    const promise = Promise.reject(error)
    promise.catch(() => undefined)
    return promise
  }

  it.each(wrap)('hides the message inside %s', (_name, build) => {
    expect(format(...build(new Error(UNKNOWN)))).not.toContain('leak-check')
  })

  it('still describes nested errors', () => {
    const cause = Object.assign(new RangeError('inner'), { code: 'E_INNER' })
    const output = format(new AggregateError([cause], 'outer', { cause }))
    expect(output).toContain('[cause]: RangeError code=E_INNER')
    expect(output).toContain('[errors 0]: RangeError code=E_INNER')
  })

  it('survives circular references', () => {
    const error: Error & { cause?: unknown } = new Error('loop')
    error.cause = error
    const object: Record<string, unknown> = { error }
    object.self = object
    expect(format(error)).toContain('[Circular]')
    expect(format(object)).toContain('[Circular]')
  })
})

describe('errors in development', () => {
  it('keeps the message but scrubs secrets in it', () => {
    const output = scrubber('development').format([new Error(`no route to ${FAKE_HOST}`)])
    expect(output).toContain(`no route to ${REDACTED}`)
    expect(output).not.toContain('leak-check')
  })
})

describe('local hostnames', () => {
  it.each(['localhost', '127.0.0.1'])('%s stays readable in development only', (host) => {
    const secrets = knownSecrets(`postgres://wiki:leak-check-password@${host}:5432/wiki`, 'x')
    const banner = `http://${host}:3000`
    expect(scrubber('development', secrets).format([banner])).toBe(banner)
    expect(scrubber('production', secrets).format([banner])).toBe(`http://${REDACTED}:3000`)
    expect(scrubber('development', secrets).format(['leak-check-password'])).toBe(REDACTED)
  })
})

describe('failing closed', () => {
  it('prints a fixed line when an argument cannot be formatted', () => {
    const hostile = {
      [Symbol.for('nodejs.util.inspect.custom')]() {
        throw new Error(UNKNOWN)
      },
    }
    expect(format(UNKNOWN, hostile)).toBe(SCRUBBER_ERROR)
    expect(scrubber().formatDir(hostile)).toBe(SCRUBBER_ERROR)
  })
})

describe('installConsoleScrubber', () => {
  function install(times = 1, mode: LoggerMode = 'production') {
    const chunks: string[] = []
    const stream = new Writable({
      write(chunk: Buffer, _encoding, done) {
        chunks.push(chunk.toString())
        done()
      },
    })
    const target = new Console(stream) as unknown as globalThis.Console
    for (let i = 0; i < times; i++) installConsoleScrubber(target, { mode, secrets: SECRETS })
    return { target, chunks }
  }

  it.each(['log', 'info', 'warn', 'error', 'debug', 'trace', 'dir'] as const)(
    'scrubs console.%s and writes once',
    (method) => {
      const { target, chunks } = install()
      target[method]({ url: FAKE_URL, error: new Error(UNKNOWN) })
      expect(chunks).toHaveLength(1)
      expect(chunks[0]).toContain(REDACTED)
      expect(chunks[0]).not.toContain('leak-check')
    },
  )

  it('covers the methods that print through the wrapped ones', () => {
    const { target, chunks } = install()
    target.group(FAKE_HOST)
    target.table([{ host: FAKE_HOST }])
    target.assert(false, new Error(UNKNOWN))
    target.count(FAKE_HOST)
    expect(chunks.length).toBeGreaterThanOrEqual(4)
    expect(chunks.join('')).not.toContain('leak-check')
  })

  it('starts the trace at the caller', () => {
    const { target, chunks } = install()
    target.trace('here')
    expect(chunks[0]).toMatch(/^Trace: here\n\s+at .*scrub-console\.test\.ts/)
  })

  it('hides errors in hidden properties from console.dir', () => {
    const { target, chunks } = install()
    const value = Object.defineProperty({}, 'error', { value: new Error(UNKNOWN) })
    target.dir(value, { showHidden: true })
    expect(chunks.join('')).not.toContain('leak-check')
  })

  it('can be retried after a failed install', () => {
    const target = new Console(new Writable()) as unknown as globalThis.Console
    Object.defineProperty(target, 'dir', { value: target.dir, writable: false })
    const attempt = () => installConsoleScrubber(target, { mode: 'production', secrets: SECRETS })
    expect(attempt).toThrow()
    // A second attempt must fail too, and not report the console as already wrapped.
    expect(attempt).toThrow()
  })

  it('wraps only once', () => {
    const { target } = install()
    const wrapped = target.log
    installConsoleScrubber(target, { mode: 'production', secrets: SECRETS })
    expect(target.log).toBe(wrapped)
  })
})
