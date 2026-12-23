// Preloaded into the server under test with NODE_OPTIONS, so the app needs no test-only route.
// The errors quote the server's own connection string, as a driver error could.
const message = (kind) => `${kind} trigger\nconnecting to ${process.env.DATABASE_URL}`

process.on('SIGUSR2', () => {
  void Promise.reject(new Error(message('rejection')))
})
process.on('SIGHUP', () => {
  setImmediate(() => {
    throw new Error(message('exception'))
  })
})
