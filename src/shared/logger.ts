import { createLogger, knownSecrets } from './create-logger'
import { env } from './env'

/** The server logger. Use it instead of console; never pass it tokens, passwords or emails. */
export const logger = createLogger({
  level: env.LOG_LEVEL,
  mode: env.NODE_ENV,
  secrets: knownSecrets(env.DATABASE_URL, env.PAYLOAD_SECRET),
})
