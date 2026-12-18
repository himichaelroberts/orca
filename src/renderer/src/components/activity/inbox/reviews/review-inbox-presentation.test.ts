import { describe, expect, it } from 'vitest'
import {
  reviewRequestKey,
  type RequestedAs,
  type ReviewRequestRow
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { scopeReviewRows } from './review-inbox-presentation'

function row(key: string, requestedAs: RequestedAs[], author?: string | null): ReviewRequestRow {
  return {
    key: reviewRequestKey('example', 'repo', Number(key)),
    account: 'Reviewer',
    host: 'local',
    title: key,
    url: '',
    orcaUrl: '',
    firstSeenAt: 0,
    checkedAt: 0,
    resolvedAt: null,
    github: {
      prState: 'open',
      author,
      requestedNow: true,
      requestedAs,
      requester: null,
      lastRequestedAt: 0,
      myLatestReview: null
    },
    attention: { readAt: null, snoozedUntil: null }
  }
}

const team: RequestedAs = { kind: 'team', org: 'example', slug: 'owners' }
const ROWS = [
  row('1', [{ kind: 'user' }], 'someone'),
  row('2', [team], 'someone'),
  row('3', [{ kind: 'user' }, team]),
  row('4', []),
  row('5', [team], 'reviewer'),
  row('6', [{ kind: 'user' }], 'REVIEWER'),
  row('7', [team], null)
]

describe('scopeReviewRows', () => {
  it('keeps direct requests, hides team-only ones by default, and never lists your own PR', () => {
    const { rows, hiddenTeamCount } = scopeReviewRows(ROWS, false)
    expect(rows.map((r) => r.title)).toEqual(['1', '3', '4'])
    expect(hiddenTeamCount).toBe(2)
  })

  it('lists team-only requests when asked, still without your own PR', () => {
    const { rows, hiddenTeamCount } = scopeReviewRows(ROWS, true)
    expect(rows.map((r) => r.title)).toEqual(['1', '2', '3', '4', '7'])
    expect(hiddenTeamCount).toBe(0)
  })
})
