import { Socket } from 'node:net'

/** Integration tests only ever use this database, on the same server as DATABASE_URL. */
export const TEST_DATABASE_NAME = 'ashfall_test'

/** Replaces only the database name in a connection string; user, host and options stay. */
export function toTestDatabaseUrl(databaseUrl: string): string {
  const url = new URL(databaseUrl)
  url.pathname = `/${TEST_DATABASE_NAME}`
  return url.toString()
}

/** Throws unless the connection string points at the test database. Never prints the URL. */
export function assertTestDatabase(databaseUrl: string): void {
  const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1))
  if (name !== TEST_DATABASE_NAME) {
    throw new Error(
      `Refusing to run integration tests: the database is not "${TEST_DATABASE_NAME}".`,
    )
  }
}

/** True when a TCP connection to the database server opens within the timeout. */
export function isReachable(databaseUrl: string, timeoutMs = 1000): Promise<boolean> {
  const url = new URL(databaseUrl)
  return new Promise((resolve) => {
    const socket = new Socket()
    const finish = (reachable: boolean) => {
      socket.destroy()
      resolve(reachable)
    }
    socket.setTimeout(timeoutMs, () => finish(false))
    socket.once('error', () => finish(false))
    socket.connect(Number(url.port || 5432), url.hostname, () => finish(true))
  })
}
