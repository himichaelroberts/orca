import { useMemo } from 'react'
import type { ReviewEntry } from '../use-activity-inbox-actions'
import { isActiveReviewCard, reviewCardAt } from './review-inbox-presentation'
import { useReviewInbox, type ReviewInbox } from './use-review-inbox'

/** Review requests as inbox rows: requested and not snoozed. Snoozed and resolved show under Reviews only. */
export function useActivityInboxReviewEntries(): {
  reviews: ReviewInbox
  reviewEntries: ReviewEntry[]
  unreadReviewRows: ReviewEntry[]
} {
  const reviews = useReviewInbox()
  const reviewEntries = useMemo<ReviewEntry[]>(
    () =>
      reviews.cards.filter(isActiveReviewCard).map((card) => ({
        kind: 'review',
        key: `review:${card.row.account}:${card.row.key}`,
        at: reviewCardAt(card.row),
        card,
        read: !card.view.lit
      })),
    [reviews.cards]
  )
  const unreadReviewRows = useMemo(
    () => reviewEntries.filter((entry) => !entry.read),
    [reviewEntries]
  )
  return { reviews, reviewEntries, unreadReviewRows }
}
