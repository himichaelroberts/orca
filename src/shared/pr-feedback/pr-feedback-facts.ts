// A pull request's review feedback as one GitHub object each: what a PR route admits once, by id.

/** The GitHub events a PR route listens for, each one kind of object. */
export const PR_FEEDBACK_EVENTS = ['review', 'review_comment', 'comment'] as const
export type PrFeedbackKind = (typeof PR_FEEDBACK_EVENTS)[number]

export function isPrFeedbackKind(event: string): event is PrFeedbackKind {
  return PR_FEEDBACK_EVENTS.some((kind) => kind === event)
}

/**
 * The GitHub object id an event key names: its last run of digits ("review:6359213215",
 * "review-comment:4935985313"). The kind comes from the rule that took it, never from the key.
 */
export function prFeedbackObjectId(key: string): string | null {
  const match = /(\d+)\D*$/.exec(key)
  return match ? match[1] : null
}

/** What Orca read about one admitted object, carried on the run's event for its prompt. */
export type PrFeedbackFacts = {
  kind: PrFeedbackKind
  objectId: string
  /** The review an inline comment belongs to; GitHub's trigger wire doesn't carry it. */
  reviewId?: string
  /** The commit the review or comment was made on. */
  eventCommit?: string
  /** The pull request's head when Orca read it. */
  headNow?: string
  /** Made on an older head than headNow: still feedback, never dropped for it. */
  stale?: true
  /** GitHub's account type for its author. */
  authorType?: 'User' | 'Bot'
  /** When it happened on GitHub, when Orca admitted it later than that (a catch-up read). */
  happenedAt?: number
  /** Found by a catch-up read rather than a webhook. */
  caughtUp?: true
  /** A bot posted this finding before, on an older commit: it persists after the fix, or came back. */
  finding?: 'persists' | 'reintroduced'
}

const FINDING_LINES = {
  persists:
    'The same bot posted this same finding on an earlier commit, so the fix since then did not hold.',
  reintroduced:
    'The same bot posted this same finding before, then reviewed a later commit without it: it came back.'
}

/** The lines a wake shows about the object beside the quoted event. */
export function prFeedbackLines(facts: PrFeedbackFacts): string[] {
  const head =
    facts.eventCommit && facts.headNow
      ? facts.stale
        ? `Made on ${facts.eventCommit.slice(0, 12)}, an older commit than the head ${facts.headNow.slice(0, 12)}: check whether it still applies, but don't skip it.`
        : `Made on the current head ${facts.headNow.slice(0, 12)}.`
      : null
  return [
    `PR feedback: ${facts.kind.replaceAll('_', ' ')} ${facts.objectId}${facts.reviewId ? ` in review ${facts.reviewId}` : ''}${facts.authorType === 'Bot' ? ' (by a bot)' : ''}`,
    ...(head ? [head] : []),
    ...(facts.finding ? [FINDING_LINES[facts.finding]] : []),
    ...(facts.caughtUp && facts.happenedAt
      ? [
          `Orca found it on reconnect; it was posted at ${new Date(facts.happenedAt).toISOString()}.`
        ]
      : [])
  ]
}
