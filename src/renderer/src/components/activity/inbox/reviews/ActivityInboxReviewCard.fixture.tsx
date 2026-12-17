import { defineFixture } from '@/component-fixtures/component-fixture'
import { ActivityInboxReviewCard, type ReviewCardActions } from './ActivityInboxReviewCard'
import { FIXTURE_NOW, REVIEW_FIXTURE_ROWS, fixtureCard } from './review-inbox-data-fixture'
import type { ReviewRequestRow } from '../../../../../../shared/github/review-inbox/review-inbox-types'

const NO_ACTIONS: ReviewCardActions = {
  onOpenInOrca: () => {},
  onOpenOnGitHub: () => {},
  onSnooze: () => {},
  onUnsnooze: () => {},
  onToggleRead: () => {}
}

const card = (row: ReviewRequestRow, stale = false) =>
  defineFixture({
    width: 400,
    render: () => (
      <div className="bg-background p-2">
        <ActivityInboxReviewCard
          card={fixtureCard(row)}
          now={FIXTURE_NOW}
          stale={stale}
          actions={NO_ACTIONS}
        />
      </div>
    )
  })

export const newDirect = card({
  ...REVIEW_FIXTURE_ROWS.newTeam,
  github: { ...REVIEW_FIXTURE_ROWS.newTeam.github, requestedAs: [{ kind: 'user' }] }
})
export const newTeam = card(REVIEW_FIXTURE_ROWS.newTeam)
export const newBotDraft = card(REVIEW_FIXTURE_ROWS.newBotDraft)
export const reRequested = card(REVIEW_FIXTURE_ROWS.reRequested)
export const seen = card(REVIEW_FIXTURE_ROWS.seen)
export const snoozed = card(REVIEW_FIXTURE_ROWS.snoozed)
export const unverifiable = card(REVIEW_FIXTURE_ROWS.unverifiable)
export const resolvedRemoved = card(REVIEW_FIXTURE_ROWS.removed)
export const resolvedReviewed = card(REVIEW_FIXTURE_ROWS.reviewed)
export const merged = card(REVIEW_FIXTURE_ROWS.merged)
export const staleNew = card(REVIEW_FIXTURE_ROWS.newTeam, true)
