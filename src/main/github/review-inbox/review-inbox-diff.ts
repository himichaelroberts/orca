// One account's poll folded into its rows. Search only discovers; a row leaves the requested list only when
// a successful confirm shows GitHub no longer requests it. A PR that can't be read keeps its row.
import { formatPullRequestDeepLink } from '../../../shared/github/pull-request-deep-link'
import {
  parseReviewRequestKey,
  type RequestedAs,
  type ReviewRequestGitHubState,
  type ReviewRequestKey,
  type ReviewRequestRow
} from '../../../shared/github/review-inbox/review-inbox-types'
import type {
  ReviewConfirmResult,
  ReviewInboxPr,
  ReviewInboxReviewer,
  ReviewInboxTeam
} from './review-inbox-source'

export type ReviewPollResult = {
  account: string
  host: string
  now: number
  /** Null when the search failed: nothing is discovered, and team membership falls back on the rows. */
  hits: ReadonlySet<ReviewRequestKey> | null
  /** The account's teams as lowercase `org/slug`; null when they can't be read. */
  myTeams: ReadonlySet<string> | null
  confirmed: ReadonlyMap<ReviewRequestKey, ReviewConfirmResult>
}

const teamKey = (team: ReviewInboxTeam): string => `${team.org}/${team.slug}`.toLowerCase()
const sameLogin = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/** The keys a poll must confirm: every hit, and every row still requested. */
export function reviewKeysToConfirm(
  rows: readonly ReviewRequestRow[],
  hits: ReadonlySet<ReviewRequestKey> | null
): ReviewRequestKey[] {
  const keys = new Set<ReviewRequestKey>(hits ?? [])
  for (const row of rows) {
    if (row.resolvedAt === null) {
      keys.add(row.key)
    }
  }
  return [...keys]
}

/** The account's requested teams on this PR, by membership when known, else by search or the row. */
function myRequestedTeams(
  pr: ReviewInboxPr,
  key: ReviewRequestKey,
  direct: boolean,
  previous: ReviewRequestRow | undefined,
  poll: ReviewPollResult
): ReviewInboxTeam[] {
  if (poll.myTeams) {
    return pr.requestedTeams.filter((team) => poll.myTeams?.has(teamKey(team)))
  }
  if (poll.hits) {
    // Search matches team requests too: a hit not requested directly came through a team.
    return poll.hits.has(key) && !direct ? pr.requestedTeams : []
  }
  const before = new Set(
    (previous?.github.requestedAs ?? []).flatMap((as) => (as.kind === 'team' ? [teamKey(as)] : []))
  )
  return pr.requestedTeams.filter((team) => before.has(teamKey(team)))
}

function namesMe(
  reviewer: ReviewInboxReviewer,
  account: string,
  teams: ReadonlySet<string>
): boolean {
  if (!reviewer) {
    return false
  }
  return reviewer.kind === 'user'
    ? sameLogin(reviewer.login, account)
    : teams.has(teamKey(reviewer))
}

function myLatestReview(
  pr: ReviewInboxPr,
  account: string
): ReviewRequestGitHubState['myLatestReview'] {
  let latest: ReviewRequestGitHubState['myLatestReview'] = null
  for (const review of pr.latestReviews) {
    if (
      sameLogin(review.login, account) &&
      (review.state === 'APPROVED' ||
        review.state === 'CHANGES_REQUESTED' ||
        review.state === 'COMMENTED') &&
      (latest === null || review.at > latest.at)
    ) {
      latest = { state: review.state, at: review.at }
    }
  }
  return latest
}

function confirmedState(
  pr: ReviewInboxPr,
  key: ReviewRequestKey,
  previous: ReviewRequestRow | undefined,
  poll: ReviewPollResult
): ReviewRequestGitHubState {
  const prState =
    pr.state === 'MERGED'
      ? 'merged'
      : pr.state === 'CLOSED'
        ? 'closed'
        : pr.isDraft
          ? 'draft'
          : 'open'
  const open = prState === 'open' || prState === 'draft'
  const direct = pr.requestedUsers.some((login) => sameLogin(login, poll.account))
  const teams = myRequestedTeams(pr, key, direct, previous, poll)
  const requestedNow = open && (direct || teams.length > 0)
  const requestedAs: RequestedAs[] = requestedNow
    ? [
        ...(direct ? [{ kind: 'user' as const }] : []),
        ...teams.map((team) => ({ kind: 'team' as const, org: team.org, slug: team.slug }))
      ]
    : (previous?.github.requestedAs ?? [])
  const mine = new Set(
    requestedAs.flatMap((as) => (as.kind === 'team' ? [`${as.org}/${as.slug}`.toLowerCase()] : []))
  )
  const requests = pr.timeline.filter((event) => event.kind === 'requested')
  // Newest event naming this account or its team; else one whose reviewer the token can't see.
  const request =
    requests.findLast((event) => namesMe(event.reviewer, poll.account, mine)) ??
    requests.findLast((event) => event.reviewer === null)
  const review = myLatestReview(pr, poll.account)
  const lastRequestedAt = request?.at ?? previous?.github.lastRequestedAt ?? null
  const state: ReviewRequestGitHubState = {
    prState,
    author: pr.author ?? null,
    requestedNow,
    requestedAs,
    requester: request?.actor ?? previous?.github.requester ?? null,
    lastRequestedAt,
    myLatestReview: review
  }
  if (!open) {
    state.resolvedReason = prState === 'merged' ? 'merged' : 'closed'
  } else if (!requestedNow) {
    const teamOnly = requestedAs.length > 0 && requestedAs.every((as) => as.kind === 'team')
    const teamRemoved = pr.timeline.some(
      (event) =>
        event.kind === 'removed' &&
        event.reviewer?.kind === 'team' &&
        mine.has(teamKey(event.reviewer))
    )
    state.resolvedReason =
      review && review.at >= (lastRequestedAt ?? 0)
        ? 'reviewed'
        : teamOnly && !teamRemoved
          ? 'team-satisfied'
          : 'removed'
  }
  return state
}

/** The rows this poll changes: confirmed, newly found, or no longer readable. */
export function diffReviewRows(
  rows: readonly ReviewRequestRow[],
  poll: ReviewPollResult
): { upserts: ReviewRequestRow[]; partial: boolean } {
  const byKey = new Map(rows.map((row) => [row.key, row]))
  const upserts: ReviewRequestRow[] = []
  let partial = false
  for (const key of reviewKeysToConfirm(rows, poll.hits)) {
    const previous = byKey.get(key)
    const result = poll.confirmed.get(key) ?? { kind: 'error' }
    if (result.kind === 'error') {
      partial = true
      continue
    }
    if (result.kind === 'denied') {
      partial = true
      if (previous && previous.resolvedAt === null && !previous.github.unverifiable) {
        upserts.push({ ...previous, github: { ...previous.github, unverifiable: true } })
      }
      continue
    }
    const github = confirmedState(result.pr, key, previous, poll)
    const stillListed = github.requestedNow
    if (!previous && !stillListed) {
      // A stale search hit: GitHub no longer requests it, and it was never shown.
      continue
    }
    const parsed = parseReviewRequestKey(key)
    upserts.push({
      key,
      account: poll.account,
      host: poll.host,
      title: result.pr.title,
      url: result.pr.url,
      orcaUrl: parsed ? formatPullRequestDeepLink({ ...parsed, tab: 'conversation' }) : '',
      firstSeenAt: previous?.firstSeenAt ?? poll.now,
      checkedAt: poll.now,
      resolvedAt: stillListed ? null : (previous?.resolvedAt ?? poll.now),
      github,
      attention: previous?.attention ?? { readAt: null, snoozedUntil: null }
    })
  }
  return { upserts, partial }
}
