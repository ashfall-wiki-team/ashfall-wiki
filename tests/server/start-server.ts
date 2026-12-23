import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const ROOT = path.resolve(import.meta.dirname, '../..')
const NEXT_BIN = path.join(ROOT, 'node_modules/next/dist/bin/next')
const fixture = (name: string) =>
  `--import=${pathToFileURL(path.join(import.meta.dirname, 'fixtures', name)).href}`
const START_TIMEOUT_MS = 30_000

export interface TestServer {
  stdout: () => string
  stderr: () => string
  request: (pathname: string) => Promise<number>
  signal: (signal: NodeJS.Signals) => void
  isRunning: () => boolean
  /** Waits until the server exits by itself and returns its exit code. */
  exitCode: () => Promise<number | null>
  stop: () => Promise<void>
}

export interface StartOptions {
  payloadSecret?: string
  /** Makes the startup hook fail; see fixtures/break-startup-hook.mjs. */
  breakHook?: 'env' | 'console'
}

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const address = probe.address()
  probe.close()
  if (address === null || typeof address === 'string') throw new Error('No free port found')
  return address.port
}

/** Starts the production build with its own environment and records everything it prints. */
export async function startServer(
  databaseUrl: string,
  { payloadSecret = 'leakcanary-payload-secret-0123456789', breakHook }: StartOptions = {},
): Promise<TestServer> {
  if (!existsSync(path.join(ROOT, '.next/BUILD_ID'))) {
    throw new Error('No production build found. Run `pnpm build` before `pnpm test:server`.')
  }
  const port = await freePort()
  const child = spawn(
    process.execPath,
    [NEXT_BIN, 'start', '--port', String(port), '--hostname', '127.0.0.1'],
    {
      cwd: ROOT,
      // Nothing is inherited except PATH. `next start` still loads .env files from the project
      // folder: the values set here win, but any other key in a local .env reaches the server.
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        NODE_OPTIONS: `--no-deprecation ${fixture('trigger-process-errors.mjs')} ${fixture('break-startup-hook.mjs')}`,
        NEXT_TELEMETRY_DISABLED: '1',
        DATABASE_URL: databaseUrl,
        PAYLOAD_SECRET: payloadSecret,
        LEAK_TEST_BREAK_HOOK: breakHook,
        LOG_LEVEL: 'info',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  const exited = once(child, 'exit')
  const isRunning = () => child.exitCode === null && child.signalCode === null

  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk))
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))

  const stop = async () => {
    if (isRunning()) child.kill('SIGTERM')
    await exited
  }

  const deadline = Date.now() + START_TIMEOUT_MS
  while (!stdout.includes('Ready in')) {
    if (!isRunning() || Date.now() > deadline) {
      await stop()
      // The output is not quoted: this error is printed before any leak check has run.
      throw new Error('The production server did not start.')
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  return {
    stdout: () => stdout,
    stderr: () => stderr,
    request: async (pathname) => {
      const response = await fetch(`http://127.0.0.1:${port}${pathname}`, { redirect: 'manual' })
      await response.arrayBuffer()
      return response.status
    },
    signal: (signal) => void child.kill(signal),
    isRunning,
    exitCode: async () => {
      await exited
      return child.exitCode
    },
    stop,
  }
}
