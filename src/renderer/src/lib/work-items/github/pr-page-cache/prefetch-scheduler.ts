export type PrefetchPriority = 'visible' | 'hover'

type Job = {
  key: string
  priority: PrefetchPriority
  holders: number
  run: () => Promise<unknown>
  sequence: number
}

export type PrefetchScheduler = {
  /** Queue `run` for `key` while the caller holds it; release drops a job that has not started. */
  request: (key: string, run: () => Promise<unknown>, priority?: PrefetchPriority) => () => void
  queuedCount: () => number
  runningCount: () => number
}

/** Visible-only background reads: deduped by key, a few at a time, hover first, each key at most
 *  once per `minIntervalMs`, and nothing while `canSpend` says the quota is low. */
export function createPrefetchScheduler({
  concurrency,
  minIntervalMs,
  maxQueued,
  canSpend = () => true,
  isFresh = () => false,
  now = Date.now
}: {
  concurrency: number
  /** How soon the same key may be read again, by what asked for it. */
  minIntervalMs: number | Record<PrefetchPriority, number>
  maxQueued: number
  canSpend?: () => boolean | Promise<boolean>
  /** True when a recent enough copy already exists, e.g. the page just read it. */
  isFresh?: (key: string) => boolean
  now?: () => number
}): PrefetchScheduler {
  const queued = new Map<string, Job>()
  const running = new Set<string>()
  const startedAt = new Map<string, number>()
  let sequence = 0
  let pumping = false

  const recentlyStarted = (key: string, priority: PrefetchPriority): boolean => {
    const at = startedAt.get(key)
    const interval = typeof minIntervalMs === 'number' ? minIntervalMs : minIntervalMs[priority]
    return at !== undefined && now() - at < interval
  }

  const next = (): Job | undefined => {
    let best: Job | undefined
    for (const job of queued.values()) {
      if (
        !best ||
        (job.priority === 'hover' && best.priority !== 'hover') ||
        (job.priority === best.priority && job.sequence > best.sequence)
      ) {
        best = job
      }
    }
    return best
  }

  const pump = async (): Promise<void> => {
    if (pumping) {
      return
    }
    pumping = true
    try {
      while (running.size < concurrency && queued.size > 0) {
        if (!(await canSpend())) {
          queued.clear()
          return
        }
        const job = next()
        if (!job) {
          return
        }
        queued.delete(job.key)
        if (isFresh(job.key) || recentlyStarted(job.key, job.priority)) {
          continue
        }
        running.add(job.key)
        startedAt.set(job.key, now())
        void job
          .run()
          .catch(() => undefined)
          .finally(() => {
            running.delete(job.key)
            void pump()
          })
      }
    } finally {
      pumping = false
    }
  }

  return {
    request: (key, run, priority = 'visible') => {
      if (running.has(key) || isFresh(key) || recentlyStarted(key, priority)) {
        return () => {}
      }
      let job = queued.get(key)
      if (job) {
        job.holders++
        if (priority === 'hover') {
          job.priority = 'hover'
          job.sequence = sequence++
        }
      } else {
        job = { key, priority, holders: 1, run, sequence: sequence++ }
        queued.set(key, job)
        // Newest visible wins: the oldest queued visible job goes once the queue is full.
        while (queued.size > maxQueued) {
          let oldest: Job | undefined
          for (const candidate of queued.values()) {
            if (
              candidate.priority === 'visible' &&
              (!oldest || candidate.sequence < oldest.sequence)
            ) {
              oldest = candidate
            }
          }
          if (!oldest) {
            break
          }
          queued.delete(oldest.key)
        }
      }
      void pump()
      const held = job
      let released = false
      return () => {
        if (released) {
          return
        }
        released = true
        held.holders--
        if (held.holders <= 0 && queued.get(key) === held) {
          queued.delete(key)
        }
      }
    },
    queuedCount: () => queued.size,
    runningCount: () => running.size
  }
}
