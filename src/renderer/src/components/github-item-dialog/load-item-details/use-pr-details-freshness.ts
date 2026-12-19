import { useEffect, useState } from 'react'
import {
  WORK_ITEM_DETAILS_FRESH_MS,
  type WorkItemDetailsCacheEntry
} from './work-item-details-cache'

/** How far to trust the PR details on screen: `refreshing` and `stale` hold merge, `updated` is a
 *  brief quiet confirmation after a background read replaced them. */
export type PrDetailsFreshness = {
  state: 'refreshing' | 'stale' | 'updated'
  fetchedAt: number
} | null

const UPDATED_VISIBLE_MS = 2500

/** Saved or older-than-fresh details are shown while their read runs, never as current. */
export function isPrDetailsUnconfirmed(
  entry: WorkItemDetailsCacheEntry | undefined,
  now = Date.now()
): boolean {
  return (
    !!entry?.details &&
    (!!entry.unverified || (!!entry.pending && now - entry.fetchedAt > WORK_ITEM_DETAILS_FRESH_MS))
  )
}

export function usePrDetailsFreshness(
  entry: WorkItemDetailsCacheEntry | undefined,
  resetKey: string | null
): PrDetailsFreshness {
  const unconfirmed = isPrDetailsUnconfirmed(entry)
  const [seen, setSeen] = useState({ resetKey, unconfirmed })
  const [updated, setUpdated] = useState(false)
  if (seen.resetKey !== resetKey || seen.unconfirmed !== unconfirmed) {
    const confirmed = seen.resetKey === resetKey && seen.unconfirmed && !unconfirmed
    setSeen({ resetKey, unconfirmed })
    setUpdated(confirmed && !!entry?.details && !entry.error)
  }
  useEffect(() => {
    if (!updated) {
      return
    }
    const timer = setTimeout(() => setUpdated(false), UPDATED_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [updated])
  if (!entry?.details) {
    return null
  }
  if (unconfirmed) {
    return { state: entry.pending ? 'refreshing' : 'stale', fetchedAt: entry.fetchedAt }
  }
  return updated ? { state: 'updated', fetchedAt: entry.fetchedAt } : null
}
