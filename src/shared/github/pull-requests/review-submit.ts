// Submitting a PR review from the desktop PR page. Deliberately IPC-only: no runtime RPC, CLI,
// mobile, web or automation surface may carry these, so an agent cannot approve through Orca.
import type { CodeHostFailure } from '../../source-control/code-host-failure-copy'

export const PR_REVIEW_EVENTS = ['COMMENT', 'APPROVE', 'REQUEST_CHANGES'] as const
export type PRReviewEvent = (typeof PR_REVIEW_EVENTS)[number]

export function isPRReviewEvent(value: unknown): value is PRReviewEvent {
  return PR_REVIEW_EVENTS.some((event) => event === value)
}

/** What GitHub says now about the PR and who the repo's gh context runs as. */
export type PRReviewSubmitContext = {
  login: string
  author: string | null
  headSha: string
  state: 'open' | 'closed'
  /** GitHub allows any verdict on a draft; Orca withholds Approve until it is marked ready. */
  draft: boolean
}

export type PRReviewSubmitBlocker =
  | 'body-required'
  | 'own-pull-request'
  | 'head-moved'
  | 'head-unknown'
  | 'pull-request-closed'
  | 'draft-approval'

export type PRReviewSubmitContextResult = ({ ok: true } & PRReviewSubmitContext) | CodeHostFailure

export type PRReviewSubmitResult =
  | { ok: true; reviewId: number; commitId: string; login: string }
  | { ok: false; blocker: PRReviewSubmitBlocker; error: string; currentHeadSha?: string }
  | CodeHostFailure

const BLOCKER_COPY: Record<PRReviewSubmitBlocker, string> = {
  'body-required': 'Write a review body to comment or request changes.',
  'own-pull-request': 'You cannot approve or request changes on your own pull request.',
  'head-moved': 'New commits since you loaded this diff. Reload to review the latest commits.',
  'head-unknown': 'Could not confirm the pull request head. Reload and try again.',
  'pull-request-closed': 'This pull request is closed.',
  'draft-approval': 'Approval waits until the pull request is marked ready for review.'
}

export function prReviewSubmitBlockerText(blocker: PRReviewSubmitBlocker): string {
  return BLOCKER_COPY[blocker]
}

function sameLogin(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase()
}

/** Shared by the dialog and main so the UI never offers what main would refuse. Fails closed on a missing head. */
export function prReviewSubmitBlocker(args: {
  event: PRReviewEvent
  body: string
  reviewedHeadSha: string | null | undefined
  context: PRReviewSubmitContext | null
}): PRReviewSubmitBlocker | null {
  if (args.event !== 'APPROVE' && !args.body.trim()) {
    return 'body-required'
  }
  if (!args.context || !args.reviewedHeadSha) {
    return 'head-unknown'
  }
  if (args.context.state !== 'open') {
    return 'pull-request-closed'
  }
  if (args.event === 'APPROVE' && args.context.draft) {
    return 'draft-approval'
  }
  if (args.event !== 'COMMENT' && sameLogin(args.context.login, args.context.author)) {
    return 'own-pull-request'
  }
  if (args.context.headSha !== args.reviewedHeadSha) {
    return 'head-moved'
  }
  return null
}

export function isOwnPullRequest(context: PRReviewSubmitContext | null): boolean {
  return !!context && sameLogin(context.login, context.author)
}
