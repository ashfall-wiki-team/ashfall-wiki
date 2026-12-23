import { inspect, types } from 'node:util'

const MAX_DEPTH = 10

// The frame formats V8 prints. A location is a path or URL with line and column, so
// `at someone (db.example:5432:1)` in a message is not taken for a frame.
const LOCATION = String.raw`(?:file://|node:|webpack|turbopack|/|[A-Za-z]:[\\/]).*:\d+:\d+`
const SPECIAL = String.raw`native|<anonymous>(?::\d+:\d+)?|index \d+`
const FRAME_LINE = new RegExp(
  String.raw`^\s+at (?:(?:async )?(?:${LOCATION}|<anonymous>)|[^()]+ \((?:${LOCATION}|${SPECIAL}|eval at .+)\))$`,
)

interface ErrorLike {
  name?: unknown
  message?: unknown
  stack?: unknown
  code?: unknown
  digest?: unknown
  cause?: unknown
  errors?: unknown
}

// Errors from another realm fail `instanceof`, and some libraries throw plain copies.
function isErrorLike(value: object): value is ErrorLike {
  return (
    value instanceof Error ||
    types.isNativeError(value) ||
    ('stack' in value && typeof value.stack === 'string' && 'message' in value)
  )
}

/**
 * The stack frames at the end of the stack. The text before them is the message as it was when
 * the stack was first read, which `error.message` may no longer match, so it is not compared.
 */
function stackFrames({ stack }: ErrorLike): string[] {
  if (typeof stack !== 'string') return []
  const frames: string[] = []
  // From the end: an older message line can look like a frame, but it is followed by more of
  // the message, which ends the search before reaching it.
  for (const line of stack.split('\n').reverse()) {
    if (FRAME_LINE.test(line)) frames.unshift(line)
    else if (frames.length > 0) break
  }
  return frames
}

/** Describes an error by name, code, digest and stack frames, never by its message. */
function describeError(error: ErrorLike, depth: number, seen: Set<object>): string {
  if (seen.has(error)) return '[Circular]'
  if (depth >= MAX_DEPTH) return '[Truncated]'
  seen.add(error)

  let header = typeof error.name === 'string' ? error.name : 'Error'
  for (const key of ['code', 'digest'] as const) {
    const value = error[key]
    if (typeof value === 'string' || typeof value === 'number') header += ` ${key}=${value}`
  }

  const lines = [header, ...stackFrames(error).map((line) => `    ${line.trim()}`)]
  const nested: Array<[string, unknown]> = [['cause', error.cause]]
  if (Array.isArray(error.errors)) {
    error.errors.forEach((item: unknown, index) => nested.push([`errors ${index}`, item]))
  }
  for (const [label, item] of nested) {
    // A cause that is not an error could hold anything, so it is left out.
    if (typeof item !== 'object' || item === null || !isErrorLike(item)) continue
    const description = describeError(item, depth + 1, seen).replaceAll('\n', '\n  ')
    lines.push(`  [${label}]: ${description}`)
  }
  seen.delete(error)
  return lines.join('\n')
}

// Not a string: the first console argument would then be read as a format string.
const printedAs = (text: string) => ({ [inspect.custom]: () => text })

function sanitize(value: unknown, depth: number, seen: Set<object>): unknown {
  if (typeof value !== 'object' || value === null) return value
  if (isErrorLike(value)) return printedAs(describeError(value, 0, new Set()))
  // Binary data holds no errors, and walking it would visit every byte.
  if (ArrayBuffer.isView(value)) return value
  // The inspected form shows the rejection reason, which cannot be read synchronously.
  if (types.isPromise(value)) return printedAs('[Promise]')
  if (seen.has(value)) return printedAs('[Circular]')
  if (depth >= MAX_DEPTH) return printedAs('[Truncated]')

  seen.add(value)
  const next = (item: unknown) => sanitize(item, depth + 1, seen)
  let result: unknown = value
  if (Array.isArray(value)) {
    result = value.map(next)
  } else if (types.isMap(value)) {
    result = new Map([...value].map(([key, item]) => [next(key), next(item)]))
  } else if (types.isSet(value)) {
    result = new Set([...value].map(next))
  } else {
    result = sanitizeProperties(value, next)
  }
  seen.delete(value)
  return result
}

/** Copies an object only when something inside it changed, so dates, URLs etc. print as usual. */
function sanitizeProperties(value: object, next: (item: unknown) => unknown): object {
  const copy: Record<PropertyKey, unknown> = {}
  let changed = false
  for (const key of Reflect.ownKeys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key)
    if (!property?.enumerable) continue
    // Getters are not called; inspect does not call them either.
    const item: unknown = 'value' in property ? property.value : printedAs('[Getter]')
    copy[key] = 'value' in property ? next(item) : item
    if ('value' in property && copy[key] !== item) changed = true
  }
  return changed ? copy : value
}

/** Replaces every error in the arguments, at any depth, with a description without its message. */
export function sanitizeErrorArgs(args: readonly unknown[]): unknown[] {
  return args.map((arg) => sanitize(arg, 0, new Set()))
}
