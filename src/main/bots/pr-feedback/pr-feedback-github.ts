// The REST reads a PR route makes: one object's facts when it is admitted, and the feedback a
// route missed while nothing was listening. Never a poller: each read answers an event or a start.
import type { PrFeedbackKind } from '../../../shared/pr-feedback/pr-feedback-facts'

export type PrFeedbackObject = {
  kind: PrFeedbackKind
  objectId: string
  reviewId?: string
  inReplyTo?: string
  eventCommit?: string
  /** The commit it was posted on; an inline comment's `commit_id` follows later pushes. */
  postedOn?: string
  /** The line it was posted at, before later pushes moved it. */
  postedLine?: number
  authorLogin?: string
  authorType?: 'User' | 'Bot'
  /** A review's state as GitHub spells it (COMMENTED, APPROVED…). */
  state?: string
  path?: string
  line?: number
  body: string
  url?: string
  createdAt: number
}

export type PrHead = { headSha: string; state: 'open' | 'closed'; merged: boolean }

function field(value: unknown, name: string): unknown {
  return value && typeof value === 'object' ? Reflect.get(value, name) : undefined
}
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined
const idText = (value: unknown): string | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value)
    ? String(value)
    : typeof value === 'string' && /^\d+$/.test(value)
      ? value
      : undefined
const timeOf = (value: unknown): number | undefined => {
  const at = typeof value === 'string' ? Date.parse(value) : Number.NaN
  return Number.isFinite(at) ? at : undefined
}

/** One review, inline comment or issue comment from its REST payload; null when it isn't one. */
export function parsePrFeedbackObject(kind: PrFeedbackKind, raw: unknown): PrFeedbackObject | null {
  const objectId = idText(field(raw, 'id'))
  const createdAt = timeOf(field(raw, kind === 'review' ? 'submitted_at' : 'created_at'))
  if (!objectId || createdAt === undefined) {
    return null
  }
  const user = field(raw, 'user')
  const userType = field(user, 'type')
  const line = field(raw, 'line') ?? field(raw, 'original_line')
  const reviewId =
    kind === 'review_comment' ? idText(field(raw, 'pull_request_review_id')) : undefined
  const inReplyTo = idText(field(raw, 'in_reply_to_id'))
  const eventCommit = text(field(raw, 'commit_id'))
  const postedOn = text(field(raw, 'original_commit_id')) ?? eventCommit
  const postedLine = field(raw, 'original_line') ?? field(raw, 'line')
  const authorLogin = text(field(user, 'login'))
  const state = kind === 'review' ? text(field(raw, 'state')) : undefined
  const path = text(field(raw, 'path'))
  const url = text(field(raw, 'html_url'))
  return {
    kind,
    objectId,
    ...(reviewId ? { reviewId } : {}),
    ...(inReplyTo ? { inReplyTo } : {}),
    ...(eventCommit ? { eventCommit } : {}),
    ...(postedOn ? { postedOn } : {}),
    ...(typeof postedLine === 'number' ? { postedLine } : {}),
    ...(authorLogin ? { authorLogin } : {}),
    ...(userType === 'Bot' || userType === 'User' ? { authorType: userType } : {}),
    ...(state ? { state } : {}),
    ...(path ? { path } : {}),
    ...(typeof line === 'number' ? { line } : {}),
    body: typeof field(raw, 'body') === 'string' ? String(field(raw, 'body')) : '',
    ...(url ? { url } : {}),
    createdAt
  }
}

export function parsePrHead(raw: unknown): PrHead | null {
  const headSha = text(field(field(raw, 'head'), 'sha'))
  const state = field(raw, 'state')
  if (!headSha || (state !== 'open' && state !== 'closed')) {
    return null
  }
  return { headSha, state, merged: field(raw, 'merged') === true }
}

/** The objects in pages of one list that came after `since`, oldest first. */
export function feedbackSince(
  kind: PrFeedbackKind,
  pages: readonly unknown[],
  since: number
): PrFeedbackObject[] {
  return pages
    .flatMap((page) => (Array.isArray(page) ? page : []))
    .map((raw) => parsePrFeedbackObject(kind, raw))
    .filter((object): object is PrFeedbackObject => object !== null && object.createdAt > since)
    .sort((a, b) => a.createdAt - b.createdAt)
}

export function splitSubject(
  subject: string
): { owner: string; repo: string; number: number } | null {
  const match = /^([\w.-]+)\/([\w.-]+)#([1-9]\d*)$/.exec(subject)
  return match ? { owner: match[1], repo: match[2], number: Number(match[3]) } : null
}

/** The REST path of one object, or of its pull request. */
export function prFeedbackObjectPath(subject: string, kind: PrFeedbackKind, objectId: string) {
  const pr = splitSubject(subject)
  if (!pr) {
    return null
  }
  const base = `repos/${pr.owner}/${pr.repo}`
  return kind === 'review'
    ? `${base}/pulls/${pr.number}/reviews/${objectId}`
    : kind === 'review_comment'
      ? `${base}/pulls/comments/${objectId}`
      : `${base}/issues/comments/${objectId}`
}

export type GitHubJsonRead = (
  path: string,
  options?: {
    paginate?: boolean
    /** Extra `gh api` arguments, such as GraphQL fields. */ args?: string[]
  }
) => Promise<unknown>

/** Reads through `gh api`; a paginated read answers its pages as one array of arrays. */
export function prFeedbackGitHub(read: GitHubJsonRead) {
  return {
    async object(subject: string, kind: PrFeedbackKind, objectId: string) {
      const path = prFeedbackObjectPath(subject, kind, objectId)
      return path ? parsePrFeedbackObject(kind, await read(path)) : null
    },
    async head(subject: string): Promise<PrHead | null> {
      const pr = splitSubject(subject)
      return pr ? parsePrHead(await read(`repos/${pr.owner}/${pr.repo}/pulls/${pr.number}`)) : null
    },
    /** Every review, inline comment and issue comment made after `since`, oldest first. */
    async since(subject: string, since: number): Promise<PrFeedbackObject[]> {
      const pr = splitSubject(subject)
      if (!pr) {
        return []
      }
      const base = `repos/${pr.owner}/${pr.repo}`
      const iso = new Date(since).toISOString()
      const [reviews, inline, comments] = await Promise.all([
        read(`${base}/pulls/${pr.number}/reviews?per_page=100`, { paginate: true }),
        read(`${base}/pulls/${pr.number}/comments?per_page=100&since=${iso}`, { paginate: true }),
        read(`${base}/issues/${pr.number}/comments?per_page=100&since=${iso}`, { paginate: true })
      ])
      const pages = (value: unknown) => (Array.isArray(value) ? value : [])
      return [
        ...feedbackSince('review', pages(reviews), since),
        ...feedbackSince('review_comment', pages(inline), since),
        ...feedbackSince('comment', pages(comments), since)
      ].sort((a, b) => a.createdAt - b.createdAt)
    }
  }
}
export type PrFeedbackGitHub = ReturnType<typeof prFeedbackGitHub>
