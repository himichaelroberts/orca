import type { GitHubWorkItem } from '../../../../shared/github/work-items/work-item-types'
import { userFromUnknown } from './work-item-field-coercion'

export function latestReviewsFromUnknown(
  value: unknown
): NonNullable<GitHubWorkItem['latestReviews']> {
  if (!Array.isArray(value)) {
    return []
  }
  const reviews: NonNullable<GitHubWorkItem['latestReviews']> = []
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) {
      continue
    }
    const raw = entry as Record<string, unknown>
    const author = userFromUnknown(raw.author)
    if (!author) {
      continue
    }
    reviews.push(reviewSummaryFromRaw(raw, author))
  }
  return reviews
}

function reviewSummaryFromRaw(
  raw: Record<string, unknown>,
  author: { login: string; avatarUrl: string }
): NonNullable<GitHubWorkItem['latestReviews']>[number] {
  const commit = raw.commit
  const commitOid =
    typeof commit === 'object' &&
    commit !== null &&
    'oid' in commit &&
    typeof commit.oid === 'string'
      ? commit.oid
      : ''
  const submittedAt = typeof raw.submittedAt === 'string' ? raw.submittedAt : ''
  return {
    login: author.login,
    state: typeof raw.state === 'string' ? raw.state : null,
    avatarUrl: author.avatarUrl,
    ...(submittedAt ? { submittedAt } : {}),
    ...(commitOid ? { commitOid } : {})
  }
}

/** Each author's last submitted review, newest first. GitHub's latestReviews drops a reviewer once re-requested. */
export function reviewHistoryFromUnknown(
  value: unknown
): NonNullable<GitHubWorkItem['reviewHistory']> {
  if (!Array.isArray(value)) {
    return []
  }
  const byLogin = new Map<string, NonNullable<GitHubWorkItem['reviewHistory']>[number]>()
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) {
      continue
    }
    const raw = entry as Record<string, unknown>
    const author = userFromUnknown(raw.author)
    // A PENDING review is the viewer's unsubmitted draft, not history.
    if (!author || raw.state === 'PENDING') {
      continue
    }
    const review = reviewSummaryFromRaw(raw, author)
    const key = author.login.toLowerCase()
    const previous = byLogin.get(key)
    if (!previous || (review.submittedAt ?? '') >= (previous.submittedAt ?? '')) {
      byLogin.set(key, review)
    }
  }
  return Array.from(byLogin.values()).sort((a, b) =>
    (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')
  )
}
