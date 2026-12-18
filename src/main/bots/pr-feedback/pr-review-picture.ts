// What a pull request's reviews say when read whole: each person's latest review, everything people
// posted after an approval, and the threads still open. `reviewDecision` and approvals at the head
// alone read green while a later COMMENTED review and its unresolved thread sit beside them.
import type { PrFeedbackObject, PrHead } from './pr-feedback-github'

export type PrReviewThread = {
  resolved: boolean
  outdated: boolean
  path?: string
  line?: number
  url?: string
  startedBy?: string
  lastBy?: string
  lastAt?: number
  replies: number
  /** Its comments' REST ids, so an inline comment can be told to sit in a resolved thread. */
  commentIds: string[]
}

export type PrReviewInput = {
  subject: string
  head: PrHead | null
  reviewDecision: string | null
  mergeState: string | null
  /** Reviews, inline comments and PR comments, any order. */
  objects: readonly PrFeedbackObject[]
  threads: readonly PrReviewThread[]
  threadsTruncated: boolean
  isBot: (object: PrFeedbackObject) => boolean
  /** Ids Orca has a receipt for: the agent's own posts, never feedback to it. */
  ownPosts: ReadonlySet<string>
}

export type PrReviewer = {
  login: string
  latest: PrFeedbackObject
  /** Their last approval: a later COMMENTED review leaves it standing, a change request ends it. */
  approval: PrFeedbackObject | null
  requestsChanges: boolean
}

export type PrReviewPicture = {
  reviewers: PrReviewer[]
  /** What people posted after the earliest standing approval, oldest first. */
  afterApproval: PrFeedbackObject[]
  unresolved: PrReviewThread[]
}

/** An empty COMMENTED review is the envelope GitHub makes for inline comments; they speak for it. */
const isEnvelope = (object: PrFeedbackObject) =>
  object.kind === 'review' && object.state === 'COMMENTED' && !object.body.trim()

export function prReviewPicture(input: PrReviewInput): PrReviewPicture {
  const human = input.objects
    .filter((object) => object.authorLogin && !input.isBot(object))
    .toSorted((a, b) => a.createdAt - b.createdAt)
  const byReviewer = new Map<string, PrReviewer>()
  for (const review of human.filter(
    (object) => object.kind === 'review' && object.state !== 'PENDING'
  )) {
    const login = review.authorLogin ?? ''
    const known = byReviewer.get(login.toLowerCase())
    const verdict = review.state !== 'COMMENTED'
    byReviewer.set(login.toLowerCase(), {
      login,
      latest: review,
      approval: review.state === 'APPROVED' ? review : verdict ? null : (known?.approval ?? null),
      requestsChanges: verdict
        ? review.state === 'CHANGES_REQUESTED'
        : (known?.requestsChanges ?? false)
    })
  }
  const reviewers = [...byReviewer.values()]
  const approvedAt = reviewers
    .map((reviewer) => reviewer.approval?.createdAt)
    .filter((at): at is number => at !== undefined)
  const since = approvedAt.length > 0 ? Math.min(...approvedAt) : null
  const settled = new Set(
    input.threads.filter((thread) => thread.resolved).flatMap((thread) => thread.commentIds)
  )
  return {
    reviewers,
    afterApproval:
      since === null
        ? []
        : human.filter(
            (object) =>
              object.createdAt > since &&
              object.state !== 'APPROVED' &&
              !isEnvelope(object) &&
              !input.ownPosts.has(object.objectId) &&
              !(object.kind === 'review_comment' && settled.has(object.objectId))
          ),
    unresolved: input.threads.filter((thread) => !thread.resolved)
  }
}

const short = (sha: string | undefined) => (sha ? sha.slice(0, 12) : 'unknown commit')
const when = (at: number) => new Date(at).toISOString()

function what(object: PrFeedbackObject): string {
  const label =
    object.kind === 'review'
      ? `${object.state ?? 'review'} review ${object.objectId}`
      : object.kind === 'review_comment'
        ? `inline comment ${object.objectId}${object.path ? ` on ${object.path}${object.line ? `:${object.line}` : ''}` : ''}${object.inReplyTo ? ` (reply to ${object.inReplyTo})` : ''}`
        : `PR comment ${object.objectId}`
  return `${label}, ${when(object.createdAt)}${object.url ? ` ${object.url}` : ''}`
}

const describe = (object: PrFeedbackObject) => `${object.authorLogin}: ${what(object)}`

export function prReviewPictureLines(input: PrReviewInput, picture: PrReviewPicture): string[] {
  const head = input.head?.headSha
  const reviewerLine = ({ login, latest, approval }: PrReviewer) => {
    const approved = approval
      ? `APPROVED on ${short(approval.eventCommit)}${approval.eventCommit === head ? ' (the head)' : ' (an older commit)'}, ${when(approval.createdAt)}`
      : null
    const later = latest !== approval ? `latest ${what(latest)}` : null
    return `- ${login}: ${[approved, later].filter(Boolean).join('; then ')}`
  }
  const open = picture.unresolved.length
  const after = picture.afterApproval.length
  const changes = picture.reviewers.filter((reviewer) => reviewer.requestsChanges)
  const approved = picture.reviewers.some((reviewer) => reviewer.approval)
  const blockers = [
    ...(approved ? [] : ['no standing approval']),
    ...(changes.length > 0
      ? [`changes requested by ${changes.map((reviewer) => reviewer.login).join(', ')}`]
      : []),
    ...(open > 0 ? [`${open} unresolved thread${open === 1 ? '' : 's'}`] : []),
    ...(after > 0 ? [`${after} post${after === 1 ? '' : 's'} after an approval to read`] : [])
  ]
  return [
    `${input.subject} at ${short(head)}${input.head ? ` (${input.head.merged ? 'merged' : input.head.state})` : ''}; reviewDecision ${input.reviewDecision ?? 'none'}, merge state ${input.mergeState ?? 'unknown'}.`,
    'Reviewers, latest each (a later COMMENTED review does not revoke an approval; both stand):',
    ...(picture.reviewers.length > 0 ? picture.reviewers.map(reviewerLine) : ['- none']),
    `Posted by people after an approval, other than your own posts and resolved threads (${after}):`,
    ...(after > 0 ? picture.afterApproval.map((object) => `- ${describe(object)}`) : ['- none']),
    `Unresolved review threads (${open}${input.threadsTruncated ? ', first 100 read' : ''}):`,
    ...(open > 0
      ? picture.unresolved.map(
          (thread) =>
            `- ${thread.path ?? 'PR'}${thread.line ? `:${thread.line}` : ''}${thread.outdated ? ' (outdated)' : ''}, started by ${thread.startedBy ?? 'unknown'}, last ${thread.lastBy ?? 'unknown'}${thread.lastAt ? ` at ${when(thread.lastAt)}` : ''}, ${thread.replies} comment${thread.replies === 1 ? '' : 's'}${thread.url ? ` ${thread.url}` : ''}`
        )
      : ['- none']),
    blockers.length > 0
      ? `Not ready on reviews: ${blockers.join('; ')}. That holds whatever reviewDecision says.`
      : 'Nothing open in reviews. Checks are separate: read them with `gh pr checks`.'
  ]
}

function field(value: unknown, ...path: string[]): unknown {
  let current = value
  for (const name of path) {
    current = current && typeof current === 'object' ? Reflect.get(current, name) : undefined
  }
  return current
}
const textOf = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

/** `reviewDecision`, `mergeStateStatus` and review threads from the GraphQL read. */
export function parsePrReviewGraph(raw: unknown): {
  reviewDecision: string | null
  mergeState: string | null
  threads: PrReviewThread[]
  truncated: boolean
} {
  const pr = field(raw, 'data', 'repository', 'pullRequest')
  const nodes = field(pr, 'reviewThreads', 'nodes')
  const total = field(pr, 'reviewThreads', 'totalCount')
  const threads = (Array.isArray(nodes) ? nodes : []).map((node): PrReviewThread => {
    const comments = field(node, 'comments', 'nodes')
    const list = Array.isArray(comments) ? comments : []
    const first: unknown = list[0]
    const last: unknown = list.at(-1)
    const line = field(node, 'line') ?? field(node, 'originalLine')
    const lastAt = Date.parse(textOf(field(last, 'createdAt')) ?? '')
    const count = field(node, 'comments', 'totalCount')
    return {
      resolved: field(node, 'isResolved') === true,
      outdated: field(node, 'isOutdated') === true,
      ...(textOf(field(node, 'path')) ? { path: textOf(field(node, 'path')) } : {}),
      ...(typeof line === 'number' ? { line } : {}),
      ...(textOf(field(first, 'url')) ? { url: textOf(field(first, 'url')) } : {}),
      ...(textOf(field(first, 'author', 'login'))
        ? { startedBy: textOf(field(first, 'author', 'login')) }
        : {}),
      ...(textOf(field(last, 'author', 'login'))
        ? { lastBy: textOf(field(last, 'author', 'login')) }
        : {}),
      ...(Number.isFinite(lastAt) ? { lastAt } : {}),
      replies: typeof count === 'number' ? count : list.length,
      commentIds: list
        .map((comment: unknown) => field(comment, 'databaseId'))
        .filter((id): id is number => typeof id === 'number')
        .map(String)
    }
  })
  return {
    reviewDecision: textOf(field(pr, 'reviewDecision')) ?? null,
    mergeState: textOf(field(pr, 'mergeStateStatus')) ?? null,
    threads,
    truncated: typeof total === 'number' && total > threads.length
  }
}

export const PR_REVIEW_GRAPH_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewDecision
      mergeStateStatus
      reviewThreads(first: 100) {
        totalCount
        nodes {
          isResolved
          isOutdated
          path
          line
          originalLine
          comments(first: 100) { totalCount nodes { databaseId author { login } createdAt url } }
        }
      }
    }
  }
}`
