import { defineFixture } from '@/component-fixtures/component-fixture'
import type {
  AuthoredPrRow,
  ReviewCoverage
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { FIXTURE_NOW } from '../reviews/review-inbox-data-fixture'
import { ActivityInboxMyPrs } from './ActivityInboxMyPrs'
import { myPullRequestsOf } from './my-prs-presentation'
import { MY_PR_FIXTURE_ROWS } from './my-prs-data-fixture'

const OK: ReviewCoverage = { status: 'ok', lastPollAt: FIXTURE_NOW - 60_000 }
const NO_ACTIONS = { onOpenInOrca: () => {}, onOpenOnGitHub: () => {} }

function section(rows: AuthoredPrRow[], coverage: ReviewCoverage) {
  return defineFixture({
    width: 420,
    render: () => (
      <div className="bg-background p-1.5">
        <ActivityInboxMyPrs
          mine={myPullRequestsOf({
            rows: [],
            coverage: OK,
            revision: 1,
            authored: { rows, coverage }
          })}
          now={FIXTURE_NOW}
          searchQuery=""
          actions={NO_ACTIONS}
        />
      </div>
    )
  })
}

/** Failing with changes requested, approved, a draft with checks running, no checks, and one GitHub refuses. */
export const withData = section(MY_PR_FIXTURE_ROWS, OK)

export const empty = section([], OK)

export const pending = section([], { status: 'pending' })

/** Rate limited: the last good list stays, greyed, under the banner. */
export const rateLimited = section(MY_PR_FIXTURE_ROWS.slice(0, 3), {
  status: 'degraded',
  reason: 'rate-limited',
  lastPollAt: FIXTURE_NOW - 60_000,
  lastGoodAt: FIXTURE_NOW - 20 * 60_000
})

export const authMissing = section([], {
  status: 'degraded',
  reason: 'gh-auth-missing',
  lastPollAt: FIXTURE_NOW - 60_000,
  lastGoodAt: null
})
