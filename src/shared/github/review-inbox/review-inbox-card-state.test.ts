import { describe, expect, it } from 'vitest'
import { deriveReviewCardState } from './review-inbox-card-state'
import type { ReviewRequestGitHubState, ReviewRequestRow } from './review-inbox-types'

const NOW = 1_000_000
const github = (patch: Partial<ReviewRequestGitHubState> = {}): ReviewRequestGitHubState => ({
  prState: 'open',
  requestedNow: true,
  requestedAs: [{ kind: 'user' }],
  requester: null,
  lastRequestedAt: 500,
  myLatestReview: null,
  ...patch
})
const row = (
  patch: Partial<ReviewRequestGitHubState>,
  attention: Partial<ReviewRequestRow['attention']> = {}
) => ({ github: github(patch), attention: { readAt: null, snoozedUntil: null, ...attention } })

describe('deriveReviewCardState', () => {
  it.each([
    ['new request', row({}), 'new', true],
    ['read', row({}, { readAt: 600 }), 'seen', false],
    ['snoozed', row({}, { readAt: 600, snoozedUntil: NOW + 1 }), 'snoozed', false],
    ['snooze passed', row({}, { readAt: 600, snoozedUntil: NOW - 1 }), 'seen', false],
    // A7: a re-request wakes a snoozed card at once.
    [
      'snoozed, then re-requested',
      row({ lastRequestedAt: 700 }, { readAt: 600, snoozedUntil: NOW + 1 }),
      're-requested',
      true
    ],
    // A8: an approval and a fresh request both stand.
    [
      'approved, then re-requested',
      row({ lastRequestedAt: 700, myLatestReview: { state: 'APPROVED', at: 600 } }),
      're-requested',
      true
    ],
    ['read after the re-request', row({ lastRequestedAt: 700 }, { readAt: 800 }), 'seen', false],
    // A9: only GitHub takes a card out of the list.
    ['request removed', row({ requestedNow: false, resolvedReason: 'removed' }), 'resolved', false],
    ['merged', row({ prState: 'merged', requestedNow: false }), 'pr-closed', false],
    // A15: kept, never silently removed.
    ['403 on confirm', row({ unverifiable: true }), 'unverifiable', false]
  ])('%s', (_name, input, state, lit) => {
    expect(deriveReviewCardState(input, NOW)).toMatchObject({ state, lit })
  })

  it('overlays draft on an open state only (A16)', () => {
    expect(deriveReviewCardState(row({ prState: 'draft' }), NOW)).toEqual({
      state: 'new',
      draft: true,
      lit: true
    })
    expect(deriveReviewCardState(row({ prState: 'draft', requestedNow: false }), NOW).draft).toBe(
      false
    )
  })
})
