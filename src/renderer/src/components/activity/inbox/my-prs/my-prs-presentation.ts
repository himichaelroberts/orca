// What a My PRs card says and where it sits: pure, so the chip, the list and the fixtures agree.
import type {
  AuthoredPrRow,
  ReviewCoverage,
  ReviewInboxSnapshot
} from '../../../../../../shared/github/review-inbox/review-inbox-types'

type Translate = (key: string, fallback: string, params?: Record<string, string | number>) => string

export type MyPullRequests = {
  /** Newest update first. */
  rows: AuthoredPrRow[]
  coverage: ReviewCoverage
  /** Failing checks or changes requested: what the chip counts. */
  attentionCount: number
}

const PENDING: ReviewCoverage = { status: 'pending' }

export function needsAuthorAttention(row: AuthoredPrRow): boolean {
  return !row.unverifiable && (row.checks === 'failing' || row.review === 'changes-requested')
}

export function myPullRequestsOf(snapshot: ReviewInboxSnapshot): MyPullRequests {
  const rows = [...(snapshot.authored?.rows ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)
  return {
    rows,
    coverage: snapshot.authored?.coverage ?? PENDING,
    attentionCount: rows.filter(needsAuthorAttention).length
  }
}

/** The My PRs chip shows once there is something under it, or coverage to warn about. */
export function myPrsChipCount(mine: MyPullRequests): number | undefined {
  return mine.rows.length > 0 || mine.coverage.status === 'degraded'
    ? mine.attentionCount
    : undefined
}

export function matchesMyPrSearch(row: AuthoredPrRow, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase()
  return (
    query.length === 0 ||
    [row.title, row.key, myPrRepoLabel(row)].some((field) => field.toLowerCase().includes(query))
  )
}

export function myPrRepoLabel(row: AuthoredPrRow): string {
  const [repo, number] = row.key.split('#')
  return `${repo} #${number}`
}

export function myPrChecksLabel(row: AuthoredPrRow, t: Translate): string {
  switch (row.checks) {
    case 'passing':
      return t('activityInbox.myPrs.checksPassing', 'Checks passing')
    case 'failing':
      return t('activityInbox.myPrs.checksFailing', 'Checks failing')
    case 'pending':
      return t('activityInbox.myPrs.checksPending', 'Checks running')
    case 'none':
      return t('activityInbox.myPrs.checksNone', 'No checks')
  }
}

export function myPrReviewLabel(row: AuthoredPrRow, t: Translate): string {
  switch (row.review) {
    case 'approved':
      return t('activityInbox.myPrs.reviewApproved', 'Approved')
    case 'changes-requested':
      return t('activityInbox.myPrs.reviewChanges', 'Changes requested')
    case 'review-required':
      return t('activityInbox.myPrs.reviewRequired', 'Review required')
    case 'none':
      return t('activityInbox.myPrs.reviewNone', 'No review decision')
  }
}
