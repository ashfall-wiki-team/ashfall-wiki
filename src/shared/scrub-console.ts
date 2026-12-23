import { formatWithOptions, inspect, type InspectOptions } from 'node:util'

import { createScrubber, type LoggerMode } from './create-logger'
import { sanitizeErrorArgs } from './sanitize-error-args'

export const SCRUBBER_ERROR = '[console scrubber error]'

const METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const

// These appear in the dev server's own banner and are no secret on a developer's machine.
const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1'])

// Global, because the bundler can load this module more than once in the same process.
const INSTALLED = Symbol.for('ashfall.consoleScrubber')

export interface ConsoleScrubberOptions {
  /** In production errors print without their message; elsewhere with the message scrubbed. */
  mode: LoggerMode
  /** Exact values to replace, for example from `knownSecrets`. */
  secrets: readonly string[]
}

export interface ConsoleScrubber {
  /** The text for a `console.log`-style call. */
  format: (args: readonly unknown[], colors?: boolean) => string
  /** The text for a `console.dir` call. */
  formatDir: (value: unknown, options?: InspectOptions) => string
}

/** Formats console arguments into one string first and scrubs the result. Never throws. */
export function createConsoleScrubber({ mode, secrets }: ConsoleScrubberOptions): ConsoleScrubber {
  const values = secrets.filter(
    (value) => !(mode === 'development' && LOCAL_HOSTNAMES.has(value.toLowerCase())),
  )
  // inspect escapes quotes and backslashes in nested strings, so that form is matched too.
  const scrub = createScrubber([...values, ...values.map((value) => inspect(value).slice(1, -1))])
  const prepare = (args: readonly unknown[]) =>
    mode === 'production' ? sanitizeErrorArgs(args) : [...args]

  const failClosed = (format: () => string) => {
    try {
      return scrub(format())
    } catch {
      // The error itself could quote the arguments, so neither is printed.
      return SCRUBBER_ERROR
    }
  }

  return {
    format: (args, colors = false) =>
      failClosed(() => formatWithOptions({ colors }, ...prepare(args))),
    formatDir: (value, options) =>
      failClosed(() =>
        inspect(prepare([value])[0], {
          ...options,
          // Sanitized errors print through a custom inspector, which dir turns off by default.
          customInspect: mode === 'production',
          // Hidden properties are not sanitized.
          showHidden: mode !== 'production' && options?.showHidden,
        }),
      ),
  }
}

/** Wraps the console so everything printed through it is scrubbed. Safe to call twice. */
export function installConsoleScrubber(target: Console, options: ConsoleScrubberOptions): void {
  if (INSTALLED in target) return
  const { format, formatDir } = createConsoleScrubber(options)
  // Every wrapper writes through these saved originals, so none can call another wrapper.
  const original = {
    log: target.log.bind(target),
    info: target.info.bind(target),
    warn: target.warn.bind(target),
    error: target.error.bind(target),
    debug: target.debug.bind(target),
  }
  const colors = { out: process.stdout.isTTY === true, err: process.stderr.isTTY === true }

  for (const method of METHODS) {
    const useColors = method === 'warn' || method === 'error' ? colors.err : colors.out
    target[method] = (...args: unknown[]) => original[method](format(args, useColors))
  }
  target.dir = (value?: unknown, dirOptions?: InspectOptions) =>
    original.log(formatDir(value, { colors: colors.out, ...dirOptions }))
  // The original trace prints through `console.error`, which is wrapped, so it is rebuilt here.
  target.trace = function trace(...args: unknown[]) {
    const holder: { stack?: string } = {}
    Error.captureStackTrace(holder, trace)
    const frames = (holder.stack ?? '').split('\n').slice(1)
    original.error([`Trace: ${format(args, colors.err)}`, ...frames].join('\n'))
  }
  // Last, so a failed attempt is never taken for a finished one.
  Object.defineProperty(target, INSTALLED, { value: true })
}
