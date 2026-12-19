import type { PrPageSnapshot } from '../../../../../../shared/github/pull-requests/pr-page-snapshot'
import type { GitHubWorkItemDetails } from '../../../../../../shared/github/work-items/work-item-types'

/** Where a snapshot came from: a read this session, or the disk copy of an earlier one. */
export type PrPageSnapshotEntry = PrPageSnapshot & { source: 'session' | 'disk' }

const MEMORY_MAX = 100
const memory = new Map<string, PrPageSnapshotEntry>()
const diskReads = new Map<string, Promise<PrPageSnapshotEntry | null>>()
const sessionReads = new Map<
  string,
  { read: Promise<GitHubWorkItemDetails | null>; startedAt: number }
>()
// Why: a read stuck this long is not worth waiting on; the page starts its own.
const JOIN_MAX_AGE_MS = 15_000

function remember(key: string, entry: PrPageSnapshotEntry): void {
  memory.delete(key)
  memory.set(key, entry)
  while (memory.size > MEMORY_MAX) {
    const oldest = memory.keys().next().value
    if (oldest === undefined) {
      break
    }
    memory.delete(oldest)
  }
}

export function peekPrPageSnapshot(key: string): PrPageSnapshotEntry | null {
  return memory.get(key) ?? null
}

/** Memory first, then one shared disk read per key. */
export function readPrPageSnapshot(key: string): Promise<PrPageSnapshotEntry | null> {
  const cached = memory.get(key)
  if (cached) {
    return Promise.resolve(cached)
  }
  const api = typeof window === 'undefined' ? undefined : window.api?.prPageSnapshots
  if (!api) {
    return Promise.resolve(null)
  }
  const existing = diskReads.get(key)
  if (existing) {
    return existing
  }
  const read = api
    .get(key)
    .then((snapshot) => {
      if (!snapshot) {
        return null
      }
      // A session read that landed meanwhile is newer than the disk copy.
      const current = memory.get(key)
      if (current && current.fetchedAt >= snapshot.fetchedAt) {
        return current
      }
      const entry: PrPageSnapshotEntry = { ...snapshot, source: 'disk' }
      remember(key, entry)
      return entry
    })
    .catch(() => null)
    .finally(() => diskReads.delete(key))
  diskReads.set(key, read)
  return read
}

export function savePrPageSnapshot(
  key: string,
  details: GitHubWorkItemDetails,
  fetchedAt = Date.now()
): void {
  const current = memory.get(key)
  if (current && current.fetchedAt > fetchedAt) {
    return
  }
  remember(key, { details, fetchedAt, source: 'session' })
  const api = typeof window === 'undefined' ? undefined : window.api?.prPageSnapshots
  void api?.set(key, { details, fetchedAt }).catch(() => undefined)
}

/** One network read per key at a time, shared by prefetch and the page; a success is saved.
 *  `join: false` (a reread after a change) never reuses a read that started before it. */
export function readPrPageDetailsOnce(
  key: string,
  load: () => Promise<GitHubWorkItemDetails | null>,
  { join = true }: { join?: boolean } = {}
): Promise<GitHubWorkItemDetails | null> {
  const existing = sessionReads.get(key)
  if (existing && join && Date.now() - existing.startedAt < JOIN_MAX_AGE_MS) {
    return existing.read
  }
  const read = Promise.resolve()
    .then(load)
    .then((details) => {
      if (details) {
        savePrPageSnapshot(key, details)
      }
      return details
    })
    .finally(() => {
      if (sessionReads.get(key)?.read === read) {
        sessionReads.delete(key)
      }
    })
  sessionReads.set(key, { read, startedAt: Date.now() })
  return read
}

/** After a change to PR #number (a merge, a comment): no copy of it counts as fresh, and no read
 *  that started before the change may be joined. Matching the number alone errs toward rereading. */
export function invalidatePrPageSnapshots(number: number): void {
  const suffix = `/${number}`
  for (const [key, entry] of memory) {
    if (key.endsWith(suffix)) {
      memory.set(key, { ...entry, source: 'disk' })
    }
  }
  for (const key of Array.from(sessionReads.keys())) {
    if (key.endsWith(suffix)) {
      sessionReads.delete(key)
    }
  }
}

export function isPrPageReadInFlight(key: string): boolean {
  return sessionReads.has(key)
}

export function resetPrPageSnapshotsForTest(): void {
  memory.clear()
  diskReads.clear()
  sessionReads.clear()
}
