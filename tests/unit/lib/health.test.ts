import { afterEach, describe, expect, it, vi } from 'vitest'

import { checkHealth, HEALTH_TIMEOUT_MS } from '@/lib/health/check'

afterEach(() => {
  vi.useRealTimers()
})

describe('checkHealth', () => {
  it('reports ok when the database answers', async () => {
    const result = await checkHealth(() => Promise.resolve())
    expect(result).toEqual({ report: { status: 'ok', db: 'ok' } })
  })

  it('reports an error and keeps the cause for the log when the probe rejects', async () => {
    const error = new Error('connection refused')
    const result = await checkHealth(() => Promise.reject(error))
    expect(result).toEqual({
      report: { status: 'error', db: 'error' },
      failure: { reason: 'error', error },
    })
  })

  it('reports an error when the probe throws synchronously', async () => {
    const error = new Error('no adapter')
    const result = await checkHealth(() => {
      throw error
    })
    expect(result.failure).toEqual({ reason: 'error', error })
  })

  it('times out within the limit when the database never answers', async () => {
    vi.useFakeTimers()
    const pending = checkHealth(() => new Promise<void>(() => {}))

    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS)

    await expect(pending).resolves.toEqual({
      report: { status: 'error', db: 'error' },
      failure: { reason: 'timeout' },
    })
    expect(HEALTH_TIMEOUT_MS).toBeLessThan(3000)
  })

  it('clears its timer and ignores a probe that fails after the timeout', async () => {
    vi.useFakeTimers()
    let rejectLate: (error: Error) => void = () => {}
    const late = new Promise<void>((_resolve, reject) => {
      rejectLate = reject
    })
    const pending = checkHealth(() => late, 100)

    await vi.advanceTimersByTimeAsync(100)
    await expect(pending).resolves.toMatchObject({ failure: { reason: 'timeout' } })

    rejectLate(new Error('too late'))
    await vi.runAllTimersAsync()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves no timer behind after a fast answer', async () => {
    vi.useFakeTimers()
    await checkHealth(() => Promise.resolve())
    expect(vi.getTimerCount()).toBe(0)
  })
})
