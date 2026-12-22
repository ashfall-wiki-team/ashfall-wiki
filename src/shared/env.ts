import { parseEnv } from './env.schema'

export { EnvValidationError, parseEnv, type Env } from './env.schema'

// Server variables never reach client bundles, so importing this from client code is a bug.
if (typeof window !== 'undefined') {
  throw new Error('src/shared/env.ts is server-only; pass values to client code as props.')
}

/** The validated environment. This module is the only place in src/ that reads process.env. */
export const env = parseEnv(process.env)
