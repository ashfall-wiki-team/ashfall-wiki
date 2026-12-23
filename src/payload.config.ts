import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { env } from './shared/env'
import { logger } from './shared/logger'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [Users],
  editor: lexicalEditor(),
  // Payload's own log lines (including driver errors it reports) go through our redaction.
  logger,
  secret: env.PAYLOAD_SECRET,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: env.DATABASE_URL,
    },
  }),
  sharp,
  plugins: [],
  // Payload otherwise reports project metadata to telemetry.payloadcms.com on every start.
  telemetry: false,
  onInit: (payload) => {
    // pg emits `error` on the pool when the server drops an idle connection (a restart, a
    // failover). Without a listener that is an uncaught exception, and Node prints the raw
    // driver error with its connection parameters. The count check keeps re-inits idempotent.
    if (payload.db.name === 'postgres' && payload.db.pool.listenerCount('error') === 0) {
      payload.db.pool.on('error', (err) => {
        logger.error({ err }, 'postgres pool lost an idle connection')
      })
    }
  },
})
