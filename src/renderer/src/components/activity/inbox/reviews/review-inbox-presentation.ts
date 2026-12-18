// What a review card says and where it sits: pure, so the inbox, the dot and the fixtures agree.
import {
  deriveReviewCardState,
  type ReviewCardView
} from '../../../../../../shared/github/review-inbox/review-inbox-card-state'
import {
  parseReviewRequestKey,
  type ReviewRequestRow
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import type { ActivityReviewsDraftFilter } from '../../../../../../shared/agent-status/presentation/agents-view-thread-filters'

export type ReviewCard = { row: ReviewRequestRow; view: ReviewCardView }

type Translate = (key: string, fallback: string, params?: Record<string, string | number>) => string

export function reviewCards(rows: readonly ReviewRequestRow[], now: number): ReviewCard[] {
  return rows.map((row) => ({ row, view: deriveReviewCardState(row, now) }))
}

/** Whether GitHub asked for this account by name; a row with no recorded reason counts, as its label says "you". */
export function isDirectReviewRequest(row: ReviewRequestRow): boolean {
  const { requestedAs } = row.github
  return requestedAs.length === 0 || requestedAs.some((as) => as.kind === 'user')
}

export function isOwnPullRequest(row: ReviewRequestRow): boolean {
  const { author } = row.github
  return !!author && author.toLowerCase() === row.account.toLowerCase()
}

/** The Drafts filter, by whether the PR is a draft now. */
export function matchesReviewDraftFilter(
  row: ReviewRequestRow,
  filter: ActivityReviewsDraftFilter
): boolean {
  const draft = row.github.prState === 'draft'
  return filter === 'all' || (filter === 'only' ? draft : !draft)
}

/**
 * The rows Reviews lists: never the account's own PRs, team-only requests (manual or CODEOWNERS) only when
 * asked for, and drafts as the Drafts filter says. GitHub doesn't mark CODEOWNERS requests, so one naming
 * you directly stays listed.
 */
export function scopeReviewRows(
  rows: readonly ReviewRequestRow[],
  showTeamRequests: boolean,
  draftFilter: ActivityReviewsDraftFilter = 'all'
): { rows: ReviewRequestRow[]; hiddenTeamCount: number; hiddenDraftCount: number } {
  const shown: ReviewRequestRow[] = []
  let hiddenTeamCount = 0
  let hiddenDraftCount = 0
  for (const row of rows) {
    if (isOwnPullRequest(row)) {
      continue
    }
    if (!showTeamRequests && !isDirectReviewRequest(row)) {
      hiddenTeamCount += 1
      continue
    }
    if (!matchesReviewDraftFilter(row, draftFilter)) {
      hiddenDraftCount += 1
      continue
    }
    shown.push(row)
  }
  return { rows: shown, hiddenTeamCount, hiddenDraftCount }
}

/** Listed with the rest of Activity: still requested and not snoozed. */
export function isActiveReviewCard(card: ReviewCard): boolean {
  const { state } = card.view
  return state === 'new' || state === 'seen' || state === 're-requested' || state === 'unverifiable'
}

export function reviewCardAt(row: ReviewRequestRow): number {
  return row.github.lastRequestedAt ?? row.firstSeenAt
}

export type ReviewGroups = {
  requested: ReviewCard[]
  snoozed: ReviewCard[]
  resolved: ReviewCard[]
}

/** Re-requested and new above seen; newest first in each group. */
export function groupReviewCards(cards: readonly ReviewCard[]): ReviewGroups {
  const rank = (card: ReviewCard): number =>
    card.view.state === 're-requested' ? 0 : card.view.state === 'new' ? 1 : 2
  const newest = (a: ReviewCard, b: ReviewCard): number => reviewCardAt(b.row) - reviewCardAt(a.row)
  const groups: ReviewGroups = { requested: [], snoozed: [], resolved: [] }
  for (const card of cards) {
    if (card.view.state === 'snoozed') {
      groups.snoozed.push(card)
    } else if (card.view.state === 'resolved' || card.view.state === 'pr-closed') {
      groups.resolved.push(card)
    } else {
      groups.requested.push(card)
    }
  }
  groups.requested.sort((a, b) => rank(a) - rank(b) || newest(a, b))
  groups.snoozed.sort(newest)
  groups.resolved.sort((a, b) => (b.row.resolvedAt ?? 0) - (a.row.resolvedAt ?? 0))
  return groups
}

/** Cards that light the dot: new or re-requested, not snoozed. */
export function litReviewCount(cards: readonly ReviewCard[]): number {
  return cards.filter((card) => card.view.lit).length
}

export function reviewRepoLabel(row: ReviewRequestRow): string {
  const pr = parseReviewRequestKey(row.key)
  return pr ? `${pr.owner}/${pr.repo} #${pr.number}` : row.key
}

export function reviewStateLabel(card: ReviewCard, t: Translate, snoozeUntil: string): string {
  const { row, view } = card
  switch (view.state) {
    case 'new':
      return t('activityInbox.review.stateNew', 'New')
    case 'seen':
      return t('activityInbox.review.stateSeen', 'Seen')
    case 're-requested':
      return t('activityInbox.review.stateReRequested', 'Re-requested')
    case 'snoozed':
      return t('activityInbox.review.stateSnoozed', 'Snoozed · until {{time}}', {
        time: snoozeUntil
      })
    case 'unverifiable':
      return t('activityInbox.review.stateUnverifiable', 'Can’t verify')
    case 'pr-closed':
      return row.github.prState === 'merged'
        ? t('activityInbox.review.stateMerged', 'PR merged')
        : t('activityInbox.review.stateClosed', 'PR closed')
    case 'resolved':
      switch (row.github.resolvedReason) {
        case 'reviewed':
          return t('activityInbox.review.stateReviewed', 'You reviewed')
        case 'team-satisfied':
          return t('activityInbox.review.stateTeamSatisfied', 'Team review done')
        case 'removed':
        case 'merged':
        case 'closed':
        case undefined:
          return t('activityInbox.review.stateRemoved', 'Request removed')
      }
  }
}

/** "you", "@org/team", or both. */
export function requestedAsLabel(row: ReviewRequestRow, t: Translate): string {
  const labels = row.github.requestedAs.map((as) =>
    as.kind === 'user' ? t('activityInbox.review.you', 'you') : `@${as.org}/${as.slug}`
  )
  return labels.length > 0 ? labels.join(', ') : t('activityInbox.review.you', 'you')
}

export function myReviewLabel(
  state: NonNullable<ReviewRequestRow['github']['myLatestReview']>['state'],
  t: Translate
): string {
  switch (state) {
    case 'APPROVED':
      return t('activityInbox.review.youApproved', 'You approved')
    case 'CHANGES_REQUESTED':
      return t('activityInbox.review.youRequestedChanges', 'You requested changes')
    case 'COMMENTED':
      return t('activityInbox.review.youCommented', 'You commented')
  }
}

export type ReviewSnoozePreset = { id: 'hour' | 'tomorrow' | 'next-week'; until: number }

/** An hour, tomorrow at 9:00, and next Monday at 9:00, in local time. */
export function reviewSnoozePresets(now: number): ReviewSnoozePreset[] {
  const at9 = (days: number): number => {
    const date = new Date(now)
    date.setDate(date.getDate() + days)
    date.setHours(9, 0, 0, 0)
    return date.getTime()
  }
  const day = new Date(now).getDay()
  const toMonday = ((8 - day) % 7) + (day === 1 ? 7 : 0)
  return [
    { id: 'hour', until: now + 60 * 60 * 1000 },
    { id: 'tomorrow', until: at9(1) },
    { id: 'next-week', until: at9(toMonday) }
  ]
}
