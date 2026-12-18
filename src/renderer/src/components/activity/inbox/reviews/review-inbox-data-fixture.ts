// Fictional review requests for fixtures and screenshots; no real names or repos.
import { deriveReviewCardState } from '../../../../../../shared/github/review-inbox/review-inbox-card-state'
import {
  reviewRequestKey,
  type ReviewRequestGitHubState,
  type ReviewRequestRow
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import type { ReviewCard } from './review-inbox-presentation'

export const FIXTURE_NOW = Date.UTC(2026, 11, 17, 15, 0)
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

export function fixtureReviewRow(
  repo: string,
  number: number,
  title: string,
  github: Partial<ReviewRequestGitHubState>,
  attention: Partial<ReviewRequestRow['attention']> = {},
  resolvedAt: number | null = null
): ReviewRequestRow {
  const [owner, name] = repo.split('/')
  return {
    key: reviewRequestKey(owner, name, number),
    account: 'you',
    host: 'local',
    title,
    url: `https://github.com/${repo}/pull/${number}`,
    orcaUrl: `orca://pull/${repo}/${number}`,
    firstSeenAt: FIXTURE_NOW - 2 * DAY,
    checkedAt: FIXTURE_NOW - MIN,
    resolvedAt,
    github: {
      prState: 'open',
      requestedNow: resolvedAt === null,
      requestedAs: [{ kind: 'user' }],
      requester: { login: 'dana-lee', isBot: false },
      lastRequestedAt: FIXTURE_NOW - 3 * HOUR,
      myLatestReview: null,
      ...github
    },
    attention: { readAt: null, snoozedUntil: null, ...attention }
  }
}

export function fixtureCard(row: ReviewRequestRow): ReviewCard {
  return { row, view: deriveReviewCardState(row, FIXTURE_NOW) }
}

export const REVIEW_FIXTURE_ROWS = {
  reRequested: fixtureReviewRow(
    'acme/payments-api',
    482,
    'Fix idempotency key reuse on retry',
    {
      lastRequestedAt: FIXTURE_NOW - 20 * MIN,
      myLatestReview: { state: 'APPROVED', at: FIXTURE_NOW - DAY }
    },
    { readAt: FIXTURE_NOW - DAY }
  ),
  newTeam: fixtureReviewRow('acme/web-console', 1207, 'Move billing settings to the new layout', {
    requester: { login: 'priya-n', isBot: false },
    requestedAs: [{ kind: 'team', org: 'acme', slug: 'platform-reviewers' }]
  }),
  newBotDraft: fixtureReviewRow('acme/infra', 88, 'Terraform: split staging state', {
    prState: 'draft',
    requester: { login: 'review-helper[bot]', isBot: true },
    lastRequestedAt: FIXTURE_NOW - 5 * HOUR
  }),
  newDraft: fixtureReviewRow('acme/web-console', 1219, 'Sketch the new invoice table', {
    prState: 'draft',
    requester: { login: 'dana-lee', isBot: false },
    lastRequestedAt: FIXTURE_NOW - 90 * MIN
  }),
  seen: fixtureReviewRow(
    'acme/payments-api',
    476,
    'Add retry budget metrics',
    { requester: { login: 'sam-ortiz', isBot: false }, lastRequestedAt: FIXTURE_NOW - 2 * DAY },
    { readAt: FIXTURE_NOW - DAY }
  ),
  unverifiable: fixtureReviewRow(
    'acme/legacy-sync',
    14,
    'Drop v1 webhook handler',
    {
      unverifiable: true,
      requester: { login: 'lee-k', isBot: false },
      lastRequestedAt: FIXTURE_NOW - 4 * DAY
    },
    { readAt: FIXTURE_NOW - 3 * DAY }
  ),
  snoozed: fixtureReviewRow(
    'acme/docs',
    301,
    'Rewrite the onboarding guide',
    { requester: { login: 'ari-b', isBot: false }, lastRequestedAt: FIXTURE_NOW - DAY },
    { readAt: FIXTURE_NOW - 2 * HOUR, snoozedUntil: FIXTURE_NOW + DAY }
  ),
  removed: fixtureReviewRow(
    'acme/web-console',
    1199,
    'Bump date-fns',
    {
      requestedNow: false,
      resolvedReason: 'removed',
      requester: { login: 'priya-n', isBot: false }
    },
    { readAt: FIXTURE_NOW - DAY },
    FIXTURE_NOW - 6 * HOUR
  ),
  reviewed: fixtureReviewRow(
    'acme/web-console',
    1203,
    'Add audit log export',
    {
      requestedNow: false,
      resolvedReason: 'reviewed',
      requester: { login: 'priya-n', isBot: false },
      myLatestReview: { state: 'CHANGES_REQUESTED', at: FIXTURE_NOW - 2 * HOUR }
    },
    { readAt: FIXTURE_NOW - 3 * HOUR },
    FIXTURE_NOW - 2 * HOUR
  ),
  merged: fixtureReviewRow(
    'acme/payments-api',
    470,
    'Refactor ledger writer',
    {
      prState: 'merged',
      requestedNow: false,
      resolvedReason: 'merged',
      requestedAs: [{ kind: 'team', org: 'acme', slug: 'payments' }]
    },
    {},
    FIXTURE_NOW - 9 * HOUR
  )
} satisfies Record<string, ReviewRequestRow>

/** Team-only requests, the bulk of a busy inbox: hidden until Teams is on. */
export const REVIEW_FIXTURE_TEAM_ROWS = [
  fixtureReviewRow('acme/web-console', 1211, 'Lazy-load the reports page', {
    requester: { login: 'sam-ortiz', isBot: false },
    requestedAs: [{ kind: 'team', org: 'acme', slug: 'frontend' }],
    lastRequestedAt: FIXTURE_NOW - 40 * MIN
  }),
  fixtureReviewRow('acme/infra', 91, 'Rotate the staging deploy key', {
    requester: { login: 'lee-k', isBot: false },
    requestedAs: [{ kind: 'team', org: 'acme', slug: 'platform-reviewers' }],
    lastRequestedAt: FIXTURE_NOW - 2 * HOUR
  }),
  fixtureReviewRow(
    'acme/payments-api',
    488,
    'Pin the ledger client version',
    {
      requester: { login: 'ari-b', isBot: false },
      requestedAs: [{ kind: 'team', org: 'acme', slug: 'payments' }],
      lastRequestedAt: FIXTURE_NOW - 3 * DAY
    },
    { readAt: FIXTURE_NOW - 2 * DAY }
  )
]

/** Your own PR, requested of your team by CODEOWNERS: never listed, Teams on or off. */
export const REVIEW_FIXTURE_OWN_ROW = fixtureReviewRow(
  'acme/web-console',
  1215,
  'Own PR: tighten the CSP header',
  {
    author: 'you',
    requester: { login: 'you', isBot: false },
    requestedAs: [{ kind: 'team', org: 'acme', slug: 'frontend' }],
    lastRequestedAt: FIXTURE_NOW - 10 * MIN
  }
)
