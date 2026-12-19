import { describe, expect, it } from 'vitest'
import { createPrefetchScheduler } from './prefetch-scheduler'

function deferred() {
  let resolve = (): void => {}
  const promise = new Promise<void>((r) => {
    resolve = r
  })
  return { promise, resolve }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('PR page prefetch scheduler', () => {
  it('reads each visible PR once however many chips show it', async () => {
    const runs: string[] = []
    const gate = deferred()
    const scheduler = createPrefetchScheduler({
      concurrency: 2,
      minIntervalMs: 60_000,
      maxQueued: 10
    })
    const run = (key: string) => () => {
      runs.push(key)
      return gate.promise
    }
    scheduler.request('acme/api#1', run('acme/api#1'))
    scheduler.request('acme/api#1', run('acme/api#1'))
    await flush()
    scheduler.request('acme/api#1', run('acme/api#1'))
    gate.resolve()
    await flush()
    // Settled moments ago: a chip scrolling back into view does not read it again.
    scheduler.request('acme/api#1', run('acme/api#1'))
    await flush()
    expect(runs).toEqual(['acme/api#1'])
  })

  it('runs at most `concurrency` reads and drops a queued read once its chip leaves view', async () => {
    const runs: string[] = []
    const gates = new Map<string, ReturnType<typeof deferred>>()
    const scheduler = createPrefetchScheduler({ concurrency: 2, minIntervalMs: 0, maxQueued: 10 })
    const request = (key: string) =>
      scheduler.request(key, () => {
        runs.push(key)
        const gate = deferred()
        gates.set(key, gate)
        return gate.promise
      })
    request('acme/api#1')
    const releaseSecond = request('acme/api#2')
    request('acme/api#3')
    request('acme/api#4')
    await flush()
    // Newest first: the chip just scrolled to is the one about to be clicked.
    expect(runs).toEqual(['acme/api#4', 'acme/api#3'])
    expect(scheduler.runningCount()).toBe(2)
    releaseSecond()
    gates.get('acme/api#4')?.resolve()
    await flush()
    gates.get('acme/api#3')?.resolve()
    await flush()
    expect(runs).toEqual(['acme/api#4', 'acme/api#3', 'acme/api#1'])
  })

  it('keeps a queued read while another chip for the same PR is still visible', async () => {
    const runs: string[] = []
    const gate = deferred()
    const scheduler = createPrefetchScheduler({ concurrency: 1, minIntervalMs: 0, maxQueued: 10 })
    scheduler.request('acme/api#1', () => gate.promise)
    const first = scheduler.request('acme/api#2', async () => void runs.push('acme/api#2'))
    scheduler.request('acme/api#2', async () => void runs.push('acme/api#2'))
    first()
    gate.resolve()
    await flush()
    expect(runs).toEqual(['acme/api#2'])
  })

  it('reads a hovered PR before the visible ones queued ahead of it', async () => {
    const runs: string[] = []
    const gate = deferred()
    const scheduler = createPrefetchScheduler({ concurrency: 1, minIntervalMs: 0, maxQueued: 10 })
    scheduler.request('acme/api#1', () => gate.promise)
    for (const key of ['acme/api#2', 'acme/api#3']) {
      scheduler.request(key, async () => void runs.push(key))
    }
    scheduler.request('acme/api#9', async () => void runs.push('acme/api#9'), 'hover')
    gate.resolve()
    await flush()
    expect(runs[0]).toBe('acme/api#9')
  })

  it('caps the queue and spends nothing while the rate-limit budget is low', async () => {
    const runs: string[] = []
    const scheduler = createPrefetchScheduler({
      concurrency: 1,
      minIntervalMs: 0,
      maxQueued: 3,
      canSpend: async () => false
    })
    for (let n = 1; n <= 50; n++) {
      scheduler.request(`acme/api#${n}`, async () => void runs.push(`acme/api#${n}`))
      expect(scheduler.queuedCount()).toBeLessThanOrEqual(3)
    }
    await flush()
    expect(runs).toEqual([])
    expect(scheduler.queuedCount()).toBe(0)
  })

  it('skips a PR whose page data is already fresh', async () => {
    const runs: string[] = []
    const scheduler = createPrefetchScheduler({
      concurrency: 2,
      minIntervalMs: 0,
      maxQueued: 10,
      isFresh: (key) => key === 'acme/api#1'
    })
    scheduler.request('acme/api#1', async () => void runs.push('acme/api#1'))
    scheduler.request('acme/api#2', async () => void runs.push('acme/api#2'))
    await flush()
    expect(runs).toEqual(['acme/api#2'])
  })

  it('rereads a PR that stays on screen only after the visible interval, a hovered one sooner', async () => {
    let now = 0
    const runs: string[] = []
    const scheduler = createPrefetchScheduler({
      concurrency: 2,
      minIntervalMs: { visible: 300_000, hover: 60_000 },
      maxQueued: 10,
      now: () => now
    })
    const run = async () => void runs.push('acme/api#1')
    scheduler.request('acme/api#1', run)
    await flush()
    now = 120_000
    scheduler.request('acme/api#1', run)
    await flush()
    expect(runs).toHaveLength(1)
    scheduler.request('acme/api#1', run, 'hover')
    await flush()
    expect(runs).toHaveLength(2)
  })
})
