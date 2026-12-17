import type React from 'react'
import { refreshReviewInbox } from '@/lib/review-inbox/review-inbox-client'
import type { ActivityInboxEntry } from '../activity-inbox-entries'
import { ActivityInboxReviewCoverage } from './ActivityInboxReviewCoverage'
import type { ReviewInbox } from './use-review-inbox'

/** Outside Reviews, the coverage banner shows only over review rows it may have left stale. */
export function ActivityInboxReviewBanner({
  inbox,
  shownEntries
}: {
  inbox: ReviewInbox
  shownEntries: readonly ActivityInboxEntry[]
}): React.JSX.Element | null {
  if (!shownEntries.some((entry) => entry.kind === 'review')) {
    return null
  }
  return (
    <ActivityInboxReviewCoverage
      coverage={inbox.snapshot.coverage}
      now={inbox.now}
      refreshing={false}
      onRetry={() => void refreshReviewInbox()}
    />
  )
}

/** The Reviews chip shows once there is something to show under it, or coverage to warn about. */
export function reviewChipCount(inbox: ReviewInbox): number | undefined {
  const shown = inbox.snapshot.rows.length > 0 || inbox.snapshot.coverage.status === 'degraded'
  return shown ? inbox.litCount : undefined
}
