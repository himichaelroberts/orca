import { defineFixture } from '@/component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import type { ActivityReviewsDraftFilter } from '../../../../../../shared/agent-status/presentation/agents-view-thread-filters'
import type {
  ReviewCoverage,
  ReviewRequestRow
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { ActivityInboxReviews } from './ActivityInboxReviews'
import { reviewInboxOf } from './use-review-inbox'
import {
  FIXTURE_NOW,
  REVIEW_FIXTURE_OWN_ROW,
  REVIEW_FIXTURE_ROWS,
  REVIEW_FIXTURE_TEAM_ROWS
} from './review-inbox-data-fixture'

const ALL = Object.values(REVIEW_FIXTURE_ROWS)
const OK: ReviewCoverage = { status: 'ok', lastPollAt: FIXTURE_NOW - 60_000 }
// Direct, team-only and your own PR together, as a busy account sees them.
const MIXED = [...ALL, ...REVIEW_FIXTURE_TEAM_ROWS, REVIEW_FIXTURE_OWN_ROW]

function Section({
  rows,
  coverage
}: {
  rows: ReviewRequestRow[]
  coverage: ReviewCoverage
}): React.JSX.Element {
  const showTeamRequests = useAppStore((s) => s.activityReviewsShowTeamRequests)
  const draftFilter = useAppStore((s) => s.activityReviewsDraftFilter)
  return (
    <div className="bg-background p-1.5">
      <ActivityInboxReviews
        inbox={reviewInboxOf(
          { rows, coverage, revision: 1 },
          FIXTURE_NOW,
          showTeamRequests,
          draftFilter
        )}
        searchQuery=""
        unreadsOnly={false}
      />
    </div>
  )
}

function section(
  rows: ReviewRequestRow[],
  coverage: ReviewCoverage,
  showTeamRequests = true,
  activityReviewsDraftFilter: ActivityReviewsDraftFilter = 'all'
) {
  return defineFixture({
    width: 420,
    store: { activityReviewsShowTeamRequests: showTeamRequests, activityReviewsDraftFilter },
    render: () => <Section rows={rows} coverage={coverage} />
  })
}

export const allStates = section(ALL, OK)

/** The default: direct requests only, the team count on the Teams chip, your own PR absent. */
export const directOnly = section(MIXED, OK, false)

/** Teams on: team-only requests listed too; your own PR (acme/web-console #1215) still absent. */
export const teamsOn = section(MIXED, OK, true)

/** Only team requests and your own PR: nothing direct, so the empty state points at Teams. */
export const noDirectRequests = section(
  [...REVIEW_FIXTURE_TEAM_ROWS, REVIEW_FIXTURE_OWN_ROW],
  OK,
  false
)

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

export const noneOk = section([], OK)

// Drafts: the two draft requests (one an app's, both labelled Early look) among the direct ones.
const REQUESTED = [
  REVIEW_FIXTURE_ROWS.newDraft,
  REVIEW_FIXTURE_ROWS.newBotDraft,
  REVIEW_FIXTURE_ROWS.reRequested,
  REVIEW_FIXTURE_ROWS.seen
]

export const draftsAll = section(REQUESTED, OK, false, 'all')

export const draftsHidden = section(REQUESTED, OK, false, 'hide')

export const draftsOnly = section(REQUESTED, OK, false, 'only')

/** Drafts only, with no draft requests: the empty state names the filter. */
export const draftsOnlyNone = section(REQUESTED.slice(2), OK, false, 'only')
