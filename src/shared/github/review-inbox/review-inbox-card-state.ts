import type { ReviewCardState, ReviewRequestRow } from './review-inbox-types'

export type ReviewCardView = {
  state: ReviewCardState
  /** Requested, but the PR went back to draft: a muted chip over the state. */
  draft: boolean
  /** Lights the Activity dot and counts on the Reviews chip. */
  lit: boolean
}

/**
 * A card's state from GitHub's state and the local marks. A re-request outranks a snooze: it wakes the
 * card at once. GitHub alone takes a card out of the requested list; marks never do.
 */
export function deriveReviewCardState(
  row: Pick<ReviewRequestRow, 'github' | 'attention'>,
  now: number
): ReviewCardView {
  const { github, attention } = row
  const draft = github.prState === 'draft'
  const view = (state: ReviewCardState): ReviewCardView => ({
    state,
    draft: draft && (state === 'new' || state === 'seen' || state === 're-requested'),
    lit: state === 'new' || state === 're-requested'
  })
  if (github.prState === 'merged' || github.prState === 'closed') {
    return view('pr-closed')
  }
  if (github.unverifiable) {
    return view('unverifiable')
  }
  if (!github.requestedNow) {
    return view('resolved')
  }
  const lastTouched = Math.max(attention.readAt ?? 0, github.myLatestReview?.at ?? 0)
  if (lastTouched > 0 && github.lastRequestedAt !== null && github.lastRequestedAt > lastTouched) {
    return view('re-requested')
  }
  if (attention.snoozedUntil !== null && attention.snoozedUntil > now) {
    return view('snoozed')
  }
  return view(attention.readAt === null ? 'new' : 'seen')
}
