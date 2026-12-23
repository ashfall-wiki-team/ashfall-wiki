import {
  pino,
  type Bindings,
  type ChildLoggerOptions,
  type DestinationStream,
  type Level,
  type LogFn,
  type Logger,
} from 'pino'

export const REDACTED = '[Redacted]'

// A key is redacted when its lower-cased name contains any of these, so `accessToken`,
// `x-api-key` and `PAYLOAD_SECRET` are caught. Over-redaction (`tokenCount`) is accepted.
const REDACTED_KEY_PARTS: readonly string[] = [
  'password',
  'passwd',
  'token',
  'secret',
  'authorization',
  'cookie',
  'apikey',
  'api_key',
  'api-key',
  'connectionstring',
  'database_url',
]

// Matched exactly, so ordinary keys such as `emailVerified` stay readable.
const REDACTED_EXACT_KEYS: ReadonlySet<string> = new Set(['email'])

function isRedactedKey(key: string): boolean {
  const lower = key.toLowerCase()
  return REDACTED_EXACT_KEYS.has(lower) || REDACTED_KEY_PARTS.some((part) => lower.includes(part))
}

// Stops at whitespace and quotes so the text around the connection string survives.
const CONNECTION_STRING = /postgres(?:ql)?:\/\/[^\s'"`<>]+/gi

// Very short values would blank out ordinary words wherever they appear.
const MIN_SECRET_LENGTH = 4

const MAX_DEPTH = 10

export type LoggerMode = 'development' | 'test' | 'production'

export interface LoggerOptions {
  level: Level
  /** In production an error logs only its name and code; elsewhere its scrubbed message too. */
  mode: LoggerMode
  /** Exact values to replace in every logged string, for example from `knownSecrets`. */
  secrets?: readonly string[]
  /** Defaults to stdout; tests pass their own stream. */
  destination?: DestinationStream
}

/**
 * The values from the environment that must never appear in a log line, in every form
 * a driver might print them: the full URL, the raw and percent-decoded password, and the
 * database hostname (driver messages such as `connect ECONNREFUSED <host>:<port>`).
 */
export function knownSecrets(databaseUrl: string, payloadSecret: string): string[] {
  const secrets = [databaseUrl, payloadSecret]
  try {
    const url = new URL(databaseUrl)
    secrets.push(url.password, url.hostname)
    secrets.push(decodeURIComponent(url.password))
  } catch {
    // An unparseable URL is still scrubbed whole; the connection-string pattern covers the rest.
  }
  return secrets
}

/** Replaces connection strings and the given secret values in a piece of text. */
export function createScrubber(secrets: readonly string[]): (text: string) => string {
  // Longest first, so a value that contains another (the URL contains the password) goes whole.
  const values = [...new Set(secrets)]
    .filter((value) => value.length >= MIN_SECRET_LENGTH)
    .sort((a, b) => b.length - a.length)

  return (text) => {
    let result = text.replace(CONNECTION_STRING, REDACTED)
    for (const value of values) result = result.split(value).join(REDACTED)
    return result
  }
}

function createSanitizer(mode: LoggerMode, scrub: (text: string) => string) {
  // Driver errors carry the connection details in their message and extra fields, so an
  // error is never logged as the raw object.
  const serializeError = (error: Error): Record<string, unknown> => {
    const result: Record<string, unknown> = { name: scrub(error.name) }
    const code: unknown = 'code' in error ? error.code : undefined
    if (typeof code === 'string') result.code = scrub(code)
    if (typeof code === 'number') result.code = code
    if (mode !== 'production') result.message = scrub(error.message)
    return result
  }

  const walk = (value: unknown, depth: number, seen: WeakSet<object>): unknown => {
    if (typeof value === 'string') return scrub(value)
    if (typeof value !== 'object' || value === null) return value
    if (value instanceof Error) return serializeError(value)
    if (value instanceof Date) return value
    if (seen.has(value)) return '[Circular]'
    if (depth >= MAX_DEPTH) return '[Truncated]'

    seen.add(value)
    const result = Array.isArray(value)
      ? value.map((item: unknown) => walk(item, depth + 1, seen))
      : Object.fromEntries(
          Object.entries(value).map(([key, item]) => [
            key,
            isRedactedKey(key) ? REDACTED : walk(item, depth + 1, seen),
          ]),
        )
    // Only the current path counts, so an object referenced twice is not called circular.
    seen.delete(value)
    return result
  }

  return { sanitize: (value: unknown) => walk(value, 0, new WeakSet()), serializeError }
}

/**
 * Builds a JSON logger that redacts sensitive keys at any depth, scrubs secrets from every
 * string, and reduces every error to its name and code (plus its scrubbed message outside
 * production). Pure: it never reads process.env.
 */
export function createLogger(options: LoggerOptions): Logger {
  const scrub = createScrubber(options.secrets ?? [])
  const { sanitize, serializeError } = createSanitizer(options.mode, scrub)

  const logger = pino(
    {
      level: options.level,
      // Drops pid and the machine hostname from every line.
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      // Values arrive already sanitized; pino's default `err` serializer would re-expand them.
      serializers: { err: (value: unknown) => value },
      hooks: {
        logMethod(args, method) {
          const [first, ...rest] = args as unknown[]
          // pino copies an error's message into `msg` when it is logged on its own.
          const sanitized =
            first instanceof Error
              ? [
                  { err: serializeError(first) },
                  ...(rest.length > 0
                    ? rest.map(sanitize)
                    : [options.mode === 'production' ? first.name : scrub(first.message)]),
                ]
              : args.map(sanitize)
          // The arguments keep their original shape (object, message, interpolation values).
          method.apply(this, sanitized as Parameters<LogFn>)
        },
      },
    },
    ...(options.destination ? [options.destination] : []),
  )

  // pino skips `formatters.bindings` for child loggers, so bindings are sanitized here.
  // Children inherit this property from their parent, so grandchildren are covered too.
  // pino types `child` as generic over custom levels; this logger defines none, so a plain
  // signature is enough, and defineProperty avoids reassigning the generic method.
  const pinoChild: (this: Logger, bindings: Bindings, options?: ChildLoggerOptions) => Logger =
    logger.child
  Object.defineProperty(logger, 'child', {
    value: function child(this: Logger, bindings: Bindings, childOptions?: ChildLoggerOptions) {
      return pinoChild.call(this, sanitize(bindings) as Bindings, childOptions)
    },
  })
  return logger
}
