import { defineFixture } from '@/component-fixtures/component-fixture'
import type { ReviewCoverage } from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { ActivityInboxReviews } from './ActivityInboxReviews'
import { litReviewCount } from './review-inbox-presentation'
import { FIXTURE_NOW, REVIEW_FIXTURE_ROWS, fixtureCard } from './review-inbox-data-fixture'

const ALL = Object.values(REVIEW_FIXTURE_ROWS)

function section(rows: typeof ALL, coverage: ReviewCoverage) {
  return defineFixture({
    width: 420,
    render: () => {
      const cards = rows.map(fixtureCard)
      return (
        <div className="bg-background p-1.5">
          <ActivityInboxReviews
            inbox={{
              snapshot: { rows, coverage, revision: 1 },
              cards,
              litCount: litReviewCount(cards),
              now: FIXTURE_NOW
            }}
            searchQuery=""
            unreadsOnly={false}
          />
        </div>
      )
    }
  })
}

export const allStates = section(ALL, { status: 'ok', lastPollAt: FIXTURE_NOW - 60_000 })

export const degraded = section(ALL.slice(0, 4), {
  status: 'degraded',
  reason: 'network',
  lastPollAt: FIXTURE_NOW - 60_000,
  lastGoodAt: FIXTURE_NOW - 15 * 60_000
})

export const authMissingEmpty = section([], {
  status: 'degraded',
  reason: 'gh-auth-missing',
  lastPollAt: FIXTURE_NOW - 60_000,
  lastGoodAt: null
})

export const noneOk = section([], { status: 'ok', lastPollAt: FIXTURE_NOW - 60_000 })
