// GitHub review requests for the Activity inbox: GitHub's own requested reviewers decide what is shown;
// read and snooze are Orca's local attention marks and never write to GitHub.

/** `owner/repo#n`, github.com only. */
export type ReviewRequestKey = `${string}/${string}#${number}`

export type RequestedAs = { kind: 'user' } | { kind: 'team'; org: string; slug: string }

export type ReviewRequestPrState = 'open' | 'draft' | 'merged' | 'closed'

export type ReviewRequestResolvedReason =
  | 'reviewed'
  | 'removed'
  | 'team-satisfied'
  | 'merged'
  | 'closed'

export type ReviewRequestGitHubState = {
  prState: ReviewRequestPrState
  /** The PR author's login; absent on rows stored before it was read. */
  author?: string | null
  /** In requested_reviewers/teams for this account at the last successful check. */
  requestedNow: boolean
  /** May be both user and team. Kept from the last time the request was seen once it is gone. */
  requestedAs: RequestedAs[]
  /** The newest REVIEW_REQUESTED_EVENT's actor; null when the timeline doesn't show it. */
  requester: { login: string; isBot: boolean } | null
  lastRequestedAt: number | null
  myLatestReview: { state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED'; at: number } | null
  resolvedReason?: ReviewRequestResolvedReason
  /** GitHub refused or no longer finds the PR (403/404): kept as it was, never removed. */
  unverifiable?: true
}

export type ReviewRequestRow = {
  key: ReviewRequestKey
  /** The gh login the row belongs to. */
  account: string
  /** Execution host id. */
  host: string
  title: string
  url: string
  orcaUrl: string
  firstSeenAt: number
  /** Last successful confirm; never presented as live. */
  checkedAt: number
  /** When GitHub stopped requesting it, or the PR closed; null while requested. */
  resolvedAt: number | null
  github: ReviewRequestGitHubState
  attention: {
    /** Snoozing marks a card read too, so a re-request after a snooze is newer than this. */
    readAt: number | null
    snoozedUntil: number | null
  }
}

/** Derived, never stored. Draft overlays any open state. */
export type ReviewCardState =
  | 'new'
  | 'seen'
  | 'snoozed'
  | 're-requested'
  | 'resolved'
  | 'pr-closed'
  | 'unverifiable'

export type ReviewCoverageReason =
  | 'gh-auth-missing'
  | 'scope-missing-read-org'
  | 'rate-limited'
  | 'network'
  | 'search-error'
  | 'partial'

export type ReviewCoverage =
  | { status: 'ok'; lastPollAt: number }
  | { status: 'pending' }
  | {
      status: 'degraded'
      lastPollAt: number | null
      lastGoodAt: number | null
      reason: ReviewCoverageReason
    }

/** Hint from any channel; never creates or deletes a row, only moves the next poll earlier. */
export type ReviewReconcileHint = {
  key?: ReviewRequestKey
  reason: 'trigger' | 'wake' | 'manual' | 'timer' | 'startup'
}

/** The newest commit's combined checks; none when it reports no checks. */
export type AuthoredPrChecks = 'passing' | 'failing' | 'pending' | 'none'

/** GitHub's review decision; none when it gives none (no required reviews on the branch). */
export type AuthoredPrReview = 'approved' | 'changes-requested' | 'review-required' | 'none'

/** An open PR the gh account authored. Held in memory by the host: no marks, nothing stored. */
export type AuthoredPrRow = {
  key: ReviewRequestKey
  /** The gh login that authored it. */
  account: string
  title: string
  url: string
  isDraft: boolean
  checks: AuthoredPrChecks
  review: AuthoredPrReview
  updatedAt: number
  /** Last successful confirm; never presented as live. */
  checkedAt: number
  /** GitHub refused or no longer finds the PR (403/404): kept as it was, never removed. */
  unverifiable?: true
}

export type AuthoredPrsSnapshot = {
  rows: AuthoredPrRow[]
  coverage: ReviewCoverage
}

export type ReviewInboxSnapshot = {
  /** Rows still requested, plus resolved rows from the last 24 hours. */
  rows: ReviewRequestRow[]
  coverage: ReviewCoverage
  /** Open PRs the accounts authored, read in the same poll; absent from an older host. */
  authored?: AuthoredPrsSnapshot
  /** Bumped by every change, so a reader can skip an unchanged snapshot. */
  revision: number
}

export type ReviewInboxMark =
  | { kind: 'read' }
  | { kind: 'unread' }
  | { kind: 'snooze'; until: number }
  | { kind: 'unsnooze' }

/** How long a resolved card stays in the Resolved tail. */
export const REVIEW_RESOLVED_TAIL_MS = 24 * 60 * 60 * 1000
/** How long a resolved row's marks are kept, so a re-request can still say "you approved 2d ago". */
export const REVIEW_MARK_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

const REVIEW_KEY = /^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)#([1-9]\d{0,9})$/

export function parseReviewRequestKey(
  value: string
): { owner: string; repo: string; number: number } | null {
  const match = REVIEW_KEY.exec(value)
  return match ? { owner: match[1], repo: match[2], number: Number(match[3]) } : null
}

export function reviewRequestKey(owner: string, repo: string, number: number): ReviewRequestKey {
  return `${owner}/${repo}#${number}`
}
