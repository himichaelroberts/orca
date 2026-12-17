import { useMemo, useSyncExternalStore } from 'react'
import { useNow } from '@/lib/window-activity/use-now'
import {
  readReviewInboxSnapshot,
  subscribeReviewInbox
} from '@/lib/review-inbox/review-inbox-client'
import type { ReviewInboxSnapshot } from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { litReviewCount, reviewCards, type ReviewCard } from './review-inbox-presentation'

export type ReviewInbox = {
  snapshot: ReviewInboxSnapshot
  cards: ReviewCard[]
  /** New or re-requested, not snoozed: what lights the dot and counts on the chip. */
  litCount: number
  now: number
}

/** The host's review rows, read while mounted; a snooze wakes on the minute. */
export function useReviewInbox(): ReviewInbox {
  const snapshot = useSyncExternalStore(subscribeReviewInbox, readReviewInboxSnapshot)
  const now = useNow(60_000)
  return useMemo(() => {
    const cards = reviewCards(snapshot.rows, now)
    return { snapshot, cards, litCount: litReviewCount(cards), now }
  }, [snapshot, now])
}

/** Whether any review request lights the Activity dot; reads only what the client holds. */
export function useReviewInboxLit(): boolean {
  return useReviewInbox().litCount > 0
}
