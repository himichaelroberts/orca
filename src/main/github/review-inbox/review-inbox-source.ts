// What the reconciler reads from GitHub, behind one seam so tests and E2E can stand in for gh.
import type {
  AuthoredPrChecks,
  AuthoredPrReview,
  ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'

export type ReviewInboxAccount = {
  user: string
  /** Classic-token scopes; null when gh lists none (a fine-grained or app token). */
  scopes: string[] | null
}

export type ReviewInboxTeam = { org: string; slug: string }

export type ReviewInboxReviewer =
  | { kind: 'user'; login: string }
  | ({ kind: 'team' } & ReviewInboxTeam)
  | null

export type ReviewInboxTimelineEvent = {
  kind: 'requested' | 'removed'
  at: number
  actor: { login: string; isBot: boolean } | null
  /** Null when the token can't see who was requested (a team it can't read). */
  reviewer: ReviewInboxReviewer
}

export type ReviewInboxPr = {
  title: string
  url: string
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  isDraft: boolean
  /** Null when GitHub no longer has the author (a deleted account). */
  author?: string | null
  requestedUsers: string[]
  requestedTeams: ReviewInboxTeam[]
  latestReviews: { login: string; state: string; at: number }[]
  timeline: ReviewInboxTimelineEvent[]
}

/** denied is a 403 or 404: the PR can't be read now. */
export type ReviewConfirmResult = ConfirmResult<ReviewInboxPr>

export type AuthoredPr = {
  title: string
  url: string
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  isDraft: boolean
  updatedAt: number
  checks: AuthoredPrChecks
  review: AuthoredPrReview
}

export type ConfirmResult<T> = { kind: 'ok'; pr: T } | { kind: 'denied' } | { kind: 'error' }

export type AuthoredConfirmResult = ConfirmResult<AuthoredPr>

export class ReviewInboxSourceError extends Error {
  constructor(
    readonly reason: 'gh-auth-missing' | 'rate-limited' | 'network' | 'search-error',
    message: string
  ) {
    super(message)
  }
}

export type ReviewInboxSource = {
  /** github.com accounts gh is logged in to; throws ReviewInboxSourceError when there are none. */
  accounts(): Promise<ReviewInboxAccount[]>
  /** Open PRs requesting the account's review, directly or through a team. */
  search(account: ReviewInboxAccount): Promise<ReviewRequestKey[]>
  /** The account's teams; null when they can't be read (no read:org). */
  myTeams(account: ReviewInboxAccount): Promise<ReviewInboxTeam[] | null>
  confirm(
    account: ReviewInboxAccount,
    keys: readonly ReviewRequestKey[]
  ): Promise<Map<ReviewRequestKey, ReviewConfirmResult>>
  /** Open PRs the account authored. */
  searchAuthored(account: ReviewInboxAccount): Promise<ReviewRequestKey[]>
  confirmAuthored(
    account: ReviewInboxAccount,
    keys: readonly ReviewRequestKey[]
  ): Promise<Map<ReviewRequestKey, AuthoredConfirmResult>>
}
