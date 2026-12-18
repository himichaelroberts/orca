import { useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { useNow } from '@/lib/window-activity/use-now'
import {
  readReviewInboxSnapshot,
  subscribeReviewInbox
} from '@/lib/review-inbox/review-inbox-client'
import type { ReviewInboxSnapshot } from '../../../../../../shared/github/review-inbox/review-inbox-types'
import {
  litReviewCount,
  reviewCards,
  scopeReviewRows,
  type ReviewCard
} from './review-inbox-presentation'

export type ReviewInbox = {
  snapshot: ReviewInboxSnapshot
  /** Scoped: no own PRs, and team-only requests only when shown. */
  cards: ReviewCard[]
  /** New or re-requested, not snoozed: what lights the dot and counts on the chip. */
  litCount: number
  /** Team-only requests left out while direct-only is on. */
  hiddenTeamCount: number
  showTeamRequests: boolean
  now: number
}

/** The inbox the dot, chip and list all read, so a hidden request lights nothing. */
export function reviewInboxOf(
  snapshot: ReviewInboxSnapshot,
  now: number,
  showTeamRequests: boolean
): ReviewInbox {
  const { rows, hiddenTeamCount } = scopeReviewRows(snapshot.rows, showTeamRequests)
  const cards = reviewCards(rows, now)
  return {
    snapshot,
    cards,
    litCount: litReviewCount(cards),
    hiddenTeamCount,
    showTeamRequests,
    now
  }
}

/** The host's review rows, read while mounted; a snooze wakes on the minute. */
export function useReviewInbox(): ReviewInbox {
  const snapshot = useSyncExternalStore(subscribeReviewInbox, readReviewInboxSnapshot)
  const now = useNow(60_000)
  const showTeamRequests = useAppStore((s) => s.activityReviewsShowTeamRequests)
  return useMemo(
    () => reviewInboxOf(snapshot, now, showTeamRequests),
    [snapshot, now, showTeamRequests]
  )
}

/** Whether any review request lights the Activity dot; reads only what the client holds. */
export function useReviewInboxLit(): boolean {
  return useReviewInbox().litCount > 0
}
