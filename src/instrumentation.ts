/**
 * Next.js calls this once when a server starts, before it handles a request.
 *
 * NEXT_RUNTIME is a constant that Next.js fills in at build time, not configuration, so it is
 * read here and not through env.ts. The imports stay inside the check to keep Node modules out
 * of an edge bundle. In the edge runtime nothing is installed: no route uses it today, and it
 * could not reach Postgres. Edge code must not log errors that carry secrets.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { env } = await import('@/shared/env')
    const { knownSecrets } = await import('@/shared/create-logger')
    const { installConsoleScrubber } = await import('@/shared/scrub-console')
    installConsoleScrubber(console, {
      mode: env.NODE_ENV,
      secrets: knownSecrets(env.DATABASE_URL, env.PAYLOAD_SECRET),
    })
  }
}
