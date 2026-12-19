// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitHubWorkItemDetails } from '../../../../../shared/github/work-items/work-item-types'
import type { PrPageSnapshot } from '../../../../../shared/github/pull-requests/pr-page-snapshot'
import {
  invalidateWorkItemDetailsCacheByMatch,
  seedWorkItemDetailsFromSnapshot,
  workItemDetailsCache
} from './work-item-details-cache'
import { ensureWorkItemDetailsFetch } from './work-item-details-fetch-settle'
import { isPrDetailsUnconfirmed } from './use-pr-details-freshness'
import {
  peekPrPageSnapshot,
  readPrPageDetailsOnce,
  readPrPageSnapshot,
  resetPrPageSnapshotsForTest
} from '@/lib/work-items/github/pr-page-cache/pr-page-snapshots'

// Synthetic data only.
function details(state: 'open' | 'merged', headSha: string): GitHubWorkItemDetails {
  return {
    item: {
      id: 'https://github.com/acme/api/pull/7',
      type: 'pr',
      number: 7,
      title: 'Change',
      state,
      url: 'https://github.com/acme/api/pull/7',
      labels: [],
      updatedAt: '2026-01-15T00:00:00Z',
      author: 'octo'
    },
    body: 'Body',
    comments: [],
    headSha
  }
}
const KEY = 'page-key'
const SNAPSHOT_KEY = 'github.com/local/ambient/acme/api/7'
const disk = new Map<string, PrPageSnapshot>()
// Fixed and long past, so every saved copy here is older than the fresh window.
const SAVED_AT = Date.UTC(2020, 0, 1)

beforeEach(() => {
  workItemDetailsCache.clear()
  resetPrPageSnapshotsForTest()
  disk.clear()
  Object.assign(window, {
    api: {
      prPageSnapshots: {
        get: async (key: string) => disk.get(key) ?? null,
        set: async (key: string, snapshot: PrPageSnapshot) => void disk.set(key, snapshot)
      }
    }
  })
})
afterEach(() => {
  Reflect.deleteProperty(window, 'api')
})

describe('PR page stale-while-revalidate', () => {
  it('paints a disk snapshot at once, marks it unconfirmed, and replaces it with the read', async () => {
    const saved = details('open', 'old-head')
    disk.set(SNAPSHOT_KEY, { details: saved, fetchedAt: SAVED_AT })
    const snapshot = await readPrPageSnapshot(SNAPSHOT_KEY)
    expect(snapshot?.source).toBe('disk')
    seedWorkItemDetailsFromSnapshot(KEY, snapshot!, false)
    expect(workItemDetailsCache.get(KEY)?.details).toBe(saved)
    expect(isPrDetailsUnconfirmed(workItemDetailsCache.get(KEY))).toBe(true)

    let finish: (value: GitHubWorkItemDetails) => void = () => {}
    const load = vi.fn(
      () =>
        new Promise<GitHubWorkItemDetails>((resolve) => {
          finish = resolve
        })
    )
    ensureWorkItemDetailsFetch(KEY, () => readPrPageDetailsOnce(SNAPSHOT_KEY, load))
    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    // The saved copy stays on screen, still unconfirmed, while the read runs.
    expect(load).toHaveBeenCalledTimes(1)
    expect(workItemDetailsCache.get(KEY)?.details).toBe(saved)
    expect(workItemDetailsCache.get(KEY)?.pending).toBeDefined()
    expect(isPrDetailsUnconfirmed(workItemDetailsCache.get(KEY))).toBe(true)

    const live = details('merged', 'new-head')
    finish(live)
    await vi.waitFor(() => expect(workItemDetailsCache.get(KEY)?.pending).toBeUndefined())
    const entry = workItemDetailsCache.get(KEY)
    expect(entry?.details).toBe(live)
    expect(entry?.unverified).toBeUndefined()
    expect(isPrDetailsUnconfirmed(entry)).toBe(false)
    // The confirmed read is what the next restart paints.
    expect(disk.get(SNAPSHOT_KEY)?.details).toBe(live)
  })

  it('keeps a failed revalidation unconfirmed instead of passing the saved copy off as current', async () => {
    seedWorkItemDetailsFromSnapshot(
      KEY,
      { details: details('open', 'old-head'), fetchedAt: SAVED_AT },
      false
    )
    ensureWorkItemDetailsFetch(KEY, async () => {
      throw new Error('offline')
    })
    await vi.waitFor(() => expect(workItemDetailsCache.get(KEY)?.pending).toBeUndefined())
    const entry = workItemDetailsCache.get(KEY)
    expect(entry?.details?.headSha).toBe('old-head')
    expect(entry?.pending).toBeUndefined()
    expect(isPrDetailsUnconfirmed(entry)).toBe(true)
  })

  it('opens a just-prefetched PR with no request, and the page joins a prefetch still running', async () => {
    let finish: (value: GitHubWorkItemDetails) => void = () => {}
    const prefetchLoad = vi.fn(
      () =>
        new Promise<GitHubWorkItemDetails>((resolve) => {
          finish = resolve
        })
    )
    const pageLoad = vi.fn(async () => details('open', 'page-head'))
    const prefetch = readPrPageDetailsOnce(SNAPSHOT_KEY, prefetchLoad)
    const joined = readPrPageDetailsOnce(SNAPSHOT_KEY, pageLoad)
    await vi.waitFor(() => expect(prefetchLoad).toHaveBeenCalled())
    finish(details('open', 'prefetched-head'))
    expect(await joined).toEqual(await prefetch)
    expect(pageLoad).not.toHaveBeenCalled()

    const fresh = peekPrPageSnapshot(SNAPSHOT_KEY)!
    expect(fresh.source).toBe('session')
    seedWorkItemDetailsFromSnapshot(KEY, fresh, true)
    ensureWorkItemDetailsFetch(KEY, pageLoad)
    // A read would have been marked pending at once; none was started.
    expect(workItemDetailsCache.get(KEY)?.pending).toBeUndefined()
    expect(pageLoad).not.toHaveBeenCalled()
    expect(isPrDetailsUnconfirmed(workItemDetailsCache.get(KEY))).toBe(false)
  })

  it('a reread after a change never joins a read that started before it', async () => {
    const before = vi.fn(() => new Promise<GitHubWorkItemDetails>(() => {}))
    const after = vi.fn(async () => details('merged', 'after'))
    void readPrPageDetailsOnce(SNAPSHOT_KEY, before)
    expect(await readPrPageDetailsOnce(SNAPSHOT_KEY, after, { join: false })).toEqual(
      details('merged', 'after')
    )
    expect(after).toHaveBeenCalledTimes(1)
  })

  it('never seeds over details the page already has', () => {
    const shown = details('merged', 'live')
    seedWorkItemDetailsFromSnapshot(KEY, { details: shown, fetchedAt: SAVED_AT + 1 }, true)
    seedWorkItemDetailsFromSnapshot(
      KEY,
      { details: details('open', 'older'), fetchedAt: SAVED_AT },
      false
    )
    expect(workItemDetailsCache.get(KEY)?.details).toBe(shown)
  })

  it('after a change to the PR, a just-prefetched copy is no longer trusted or joined', async () => {
    const stale = vi.fn(() => new Promise<GitHubWorkItemDetails>(() => {}))
    await readPrPageDetailsOnce(SNAPSHOT_KEY, async () => details('open', 'before-merge'))
    void readPrPageDetailsOnce(SNAPSHOT_KEY, stale)
    invalidateWorkItemDetailsCacheByMatch({ repoPath: '/src/api', type: 'pr', number: 7 })
    expect(peekPrPageSnapshot(SNAPSHOT_KEY)?.source).toBe('disk')
    const after = vi.fn(async () => details('merged', 'after-merge'))
    expect((await readPrPageDetailsOnce(SNAPSHOT_KEY, after))?.item.state).toBe('merged')
  })
})
