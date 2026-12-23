import { z } from 'zod'

const MESSAGES = {
  required: 'is required',
  postgresUrl: 'must start with postgres:// or postgresql://',
  secretLength: 'must be at least 32 characters',
  nodeEnv: 'must be development, test or production',
  logLevel: 'must be fatal, error, warn, info, debug or trace',
  invalid: 'is invalid',
} as const

// An empty value (for example `PAYLOAD_SECRET=` in a shell) counts as missing.
const emptyToUndefined = (value: unknown) => (value === '' ? undefined : value)

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace'] as const

const EnvSchema = z.object({
  DATABASE_URL: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: MESSAGES.required })
      .refine((value) => /^postgres(ql)?:\/\//.test(value), MESSAGES.postgresUrl),
  ),
  PAYLOAD_SECRET: z.preprocess(
    emptyToUndefined,
    z.string({ error: MESSAGES.required }).min(32, MESSAGES.secretLength),
  ),
  NODE_ENV: z.preprocess(
    emptyToUndefined,
    z
      .enum(['development', 'test', 'production'], { error: MESSAGES.nodeEnv })
      // The Payload CLI does not set NODE_ENV; Next.js and Vercel always do.
      .default('development'),
  ),
  LOG_LEVEL: z.preprocess(
    emptyToUndefined,
    z.enum(LOG_LEVELS, { error: MESSAGES.logLevel }).default('info'),
  ),
})

export type Env = z.infer<typeof EnvSchema>

const KNOWN_MESSAGES: ReadonlySet<string> = new Set(Object.values(MESSAGES))

/**
 * Lists every invalid variable with a reason. The message never contains a value,
 * and `cause` is left empty because zod issues carry the input.
 */
export class EnvValidationError extends Error {
  readonly variables: readonly string[]

  constructor(problems: ReadonlyArray<{ variable: string; reason: string }>) {
    const lines = problems.map(({ variable, reason }) => `  - ${variable}: ${reason}`)
    super(
      [
        'Invalid environment variables:',
        ...lines,
        'See .env.example and docs/environment.md.',
      ].join('\n'),
    )
    this.name = 'EnvValidationError'
    this.variables = problems.map(({ variable }) => variable)
  }
}

/** Validates a plain object of environment variables. Pure: never reads process.env. */
export function parseEnv(input: Readonly<Record<string, string | undefined>>): Env {
  const result = EnvSchema.safeParse(input)
  if (result.success) return result.data

  const problems = result.error.issues.map((issue) => ({
    variable: String(issue.path[0] ?? '(unknown)'),
    // Only our own fixed messages are shown; anything else from zod could quote the value.
    reason: KNOWN_MESSAGES.has(issue.message) ? issue.message : MESSAGES.invalid,
  }))
  throw new EnvValidationError(problems)
}
