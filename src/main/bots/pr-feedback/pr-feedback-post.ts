// An agent's own post on a pull request: the intent is committed before the GitHub write, the
// receipt after it, so the post's webhook is recognized whichever arrives first.
import { randomUUID } from 'node:crypto'
import type { PrFeedbackKind } from '../../../shared/pr-feedback/pr-feedback-facts'
import { splitSubject, type PrFeedbackGitHub, type PrFeedbackObject } from './pr-feedback-github'
import { bodySha, type PrIntent, type PrPostKind } from './pr-feedback-intent-types'

/** Reviews stay a person's act on the PR page (item 437, and the review-surface guard). */
export const AGENT_REVIEW_REFUSAL =
  'Agents never submit pull request reviews: approving, requesting changes and reviewing are left to people. Post a comment or a thread reply, or tell your owner what you would decide.'

export type PrPostInput = {
  botId: string
  chatId: string
  subject: string
  // review and event are refused by name rather than dropped, so a caller hears why.
  kind: PrPostKind | 'review'
  body: string
  /** reply: the review comment it answers. */
  inReplyTo?: string
  event?: string
}

export type PrIntentStore = {
  prIntentBegin(intent: Omit<PrIntent, 'state' | 'githubId' | 'reviewId'>): Promise<void>
  prIntentSettle(
    intentId: string,
    outcome:
      | { state: 'published'; githubId: string; reviewId: string | null }
      | { state: 'failed' | 'abandoned' },
    at: number
  ): Promise<PrIntent | null>
}

/** `gh api` with a JSON answer. */
export type GhJsonWrite = (args: string[]) => Promise<unknown>

export type PrPostResult = { intentId: string; githubId: string; url: string | null }

function writeArgs(input: PrPostInput & { kind: PrPostKind }): string[] {
  const pr = splitSubject(input.subject)
  if (!pr) {
    throw new Error(`Not a pull request: ${input.subject}. Name it as owner/repo#123.`)
  }
  const base = `repos/${pr.owner}/${pr.repo}`
  if (input.kind === 'reply') {
    if (!input.inReplyTo || !/^\d+$/.test(input.inReplyTo)) {
      throw new Error('A reply needs --to <review comment id>.')
    }
    return [
      'api',
      '-X',
      'POST',
      `${base}/pulls/${pr.number}/comments/${input.inReplyTo}/replies`,
      '-f',
      `body=${input.body}`
    ]
  }
  return ['api', '-X', 'POST', `${base}/issues/${pr.number}/comments`, '-f', `body=${input.body}`]
}

function receiptOf(
  answer: unknown
): { githubId: string; reviewId: string | null; url: string | null } | null {
  const field = (name: string): unknown =>
    answer && typeof answer === 'object' ? Reflect.get(answer, name) : undefined
  const id = field('id')
  if (typeof id !== 'number' && typeof id !== 'string') {
    return null
  }
  const review = field('pull_request_review_id')
  const url = field('html_url')
  return {
    githubId: String(id),
    reviewId: typeof review === 'number' || typeof review === 'string' ? String(review) : null,
    url: typeof url === 'string' ? url : null
  }
}

export async function postPrFeedback(
  deps: {
    intents: PrIntentStore
    write: GhJsonWrite
    now: () => number
    /** Settles an intent whose write failed or lost its answer: GitHub may still have it. */
    reconcile: (intentId: string) => void
    newId?: () => string
  },
  input: PrPostInput
): Promise<PrPostResult> {
  const { kind } = input
  if (kind === 'review' || input.event !== undefined) {
    throw new Error(AGENT_REVIEW_REFUSAL)
  }
  if (!input.body.trim()) {
    throw new Error('Say something: --text is empty.')
  }
  const args = writeArgs({ ...input, kind })
  const intentId = (deps.newId ?? randomUUID)()
  await deps.intents.prIntentBegin({
    intentId,
    botId: input.botId,
    chatId: input.chatId,
    subject: input.subject,
    kind,
    inReplyTo: input.inReplyTo ?? null,
    bodySha: bodySha(input.body),
    createdAt: deps.now()
  })
  let answer: unknown
  try {
    answer = await deps.write(args)
  } catch (error) {
    // Left pending, never failed: the post may be on GitHub with its answer lost.
    deps.reconcile(intentId)
    throw error
  }
  const receipt = receiptOf(answer)
  if (!receipt) {
    deps.reconcile(intentId)
    throw new Error('GitHub took the post but its answer named no id.')
  }
  await deps.intents.prIntentSettle(
    intentId,
    { state: 'published', githubId: receipt.githubId, reviewId: receipt.reviewId },
    deps.now()
  )
  return { intentId, githubId: receipt.githubId, url: receipt.url }
}

/** The GitHub kind of object each post kind makes. */
export const POSTED_KIND: Record<PrPostKind, PrFeedbackKind> = {
  comment: 'comment',
  reply: 'review_comment'
}

/** Whether a posted object is this intent's: same kind, thread and words. */
export function objectMatchesIntent(object: PrFeedbackObject, intent: PrIntent): boolean {
  // A reply arrives as its comment and an empty COMMENTED review around it.
  if (object.kind === 'review' && intent.kind === 'reply') {
    return object.body.trim() === ''
  }
  if (POSTED_KIND[intent.kind] !== object.kind) {
    return false
  }
  if (intent.kind === 'reply' && object.inReplyTo && intent.inReplyTo !== object.inReplyTo) {
    return false
  }
  return bodySha(object.body) === intent.bodySha
}

/**
 * Settles an intent from GitHub itself: its post is the owner account's object of its kind and words
 * made after it. Found, it is published; not found once its write can no longer land, abandoned.
 */
export async function reconcileIntent(
  deps: {
    intents: PrIntentStore & { prIntentGet(intentId: string): Promise<PrIntent | null> }
    github: PrFeedbackGitHub
    ownerLogin: () => Promise<string | null>
    now: () => number
  },
  intentId: string,
  final: boolean
): Promise<PrIntent | null> {
  const intent = await deps.intents.prIntentGet(intentId)
  if (!intent || intent.state !== 'pending') {
    return intent
  }
  const login = (await deps.ownerLogin())?.toLowerCase()
  const objects = await deps.github.since(intent.subject, intent.createdAt - 5_000)
  const posted = objects.find(
    (object) =>
      object.kind === POSTED_KIND[intent.kind] &&
      (!login || object.authorLogin?.toLowerCase() === login) &&
      objectMatchesIntent(object, intent)
  )
  if (posted) {
    return await deps.intents.prIntentSettle(
      intentId,
      { state: 'published', githubId: posted.objectId, reviewId: posted.reviewId ?? null },
      deps.now()
    )
  }
  return final
    ? await deps.intents.prIntentSettle(intentId, { state: 'abandoned' }, deps.now())
    : intent
}
