// Preloaded into the server under test. Makes src/instrumentation.ts fail in a chosen way.
const mode = process.env.LEAK_TEST_BREAK_HOOK

if (mode === 'env') {
  // next.config.ts validates the environment first and would exit, so the value is spoiled
  // just after Next.js reports that it has loaded the config.
  const write = process.stdout.write.bind(process.stdout)
  process.stdout.write = (chunk, ...rest) => {
    if (String(chunk).includes('next.config.ts')) {
      process.env.PAYLOAD_SECRET = 'leakcanary-payload-secret'
    }
    return write(chunk, ...rest)
  }
}

if (mode === 'console') {
  // `log` is the first method to be wrapped, so the error is thrown with nothing wrapped yet.
  const log = console.log
  Object.defineProperty(console, 'log', {
    get: () => log,
    set: () => {
      throw new Error(`cannot replace console.log for ${process.env.DATABASE_URL}`)
    },
  })
}
