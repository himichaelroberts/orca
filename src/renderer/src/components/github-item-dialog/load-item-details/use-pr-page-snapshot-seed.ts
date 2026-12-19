import { useEffect, useMemo } from 'react'
import { prPageSnapshotKeyFor } from '@/lib/work-items/github/pr-page-cache/pr-page-prefetch'
import {
  peekPrPageSnapshot,
  readPrPageSnapshot,
  type PrPageSnapshotEntry
} from '@/lib/work-items/github/pr-page-cache/pr-page-snapshots'
import {
  matchesGitHubWorkItemTarget,
  type GitHubWorkItemTarget
} from '../../../../../shared/github/work-items/work-item-target'
import type { GhAccountBinding } from '../../../../../shared/github/accounts/account-binding'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  seedWorkItemDetailsFromSnapshot,
  WORK_ITEM_DETAILS_FRESH_MS,
  workItemDetailsCache
} from './work-item-details-cache'

/** A PR's saved snapshot (prefetched, or from disk after a restart) paints before its read lands.
 *  Call before the effect that starts the read, so a session snapshot seeded here can satisfy it. */
export function usePrPageSnapshotSeed({
  isPullRequest,
  resource,
  canUseDetailsRepoContext,
  operationTarget,
  expectedGhAccount,
  detailsCacheKey
}: {
  isPullRequest: boolean
  resource: GitHubWorkItemTarget | null
  canUseDetailsRepoContext: boolean
  operationTarget: RuntimeClientTarget
  expectedGhAccount: GhAccountBinding | null | undefined
  detailsCacheKey: string | null
}): string | null {
  const snapshotKey = useMemo(
    () =>
      isPullRequest && resource && canUseDetailsRepoContext
        ? prPageSnapshotKeyFor({
            repository: resource.repository,
            number: resource.number,
            target: operationTarget,
            expectedGhAccount
          })
        : null,
    [isPullRequest, resource, canUseDetailsRepoContext, operationTarget, expectedGhAccount]
  )
  useEffect(() => {
    if (!snapshotKey || !detailsCacheKey || workItemDetailsCache.get(detailsCacheKey)?.details) {
      return
    }
    const seed = (snapshot: PrPageSnapshotEntry): void => {
      if (resource && !matchesGitHubWorkItemTarget(snapshot.details.item, resource)) {
        return
      }
      const fresh =
        snapshot.source === 'session' &&
        Date.now() - snapshot.fetchedAt <= WORK_ITEM_DETAILS_FRESH_MS
      seedWorkItemDetailsFromSnapshot(detailsCacheKey, snapshot, fresh)
    }
    const remembered = peekPrPageSnapshot(snapshotKey)
    if (remembered) {
      seed(remembered)
      return
    }
    let live = true
    void readPrPageSnapshot(snapshotKey).then((snapshot) => {
      if (live && snapshot) {
        seed(snapshot)
      }
    })
    return () => {
      live = false
    }
  }, [snapshotKey, detailsCacheKey, resource])
  return snapshotKey
}
