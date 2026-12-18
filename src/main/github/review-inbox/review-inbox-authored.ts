// One account's authored-PR poll folded into its rows. Search discovers; a row leaves only when a successful
// confirm shows the PR closed or merged. A PR that can't be read keeps its last row, as review rows do.
import type {
  AuthoredPrRow,
  ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'
import type { AuthoredConfirmResult } from './review-inbox-source'

/** Every hit, and every row already listed (it may have merged since). */
export function authoredKeysToConfirm(
  rows: readonly AuthoredPrRow[],
  hits: ReadonlySet<ReviewRequestKey> | null
): ReviewRequestKey[] {
  return [...new Set<ReviewRequestKey>([...(hits ?? []), ...rows.map((row) => row.key)])]
}

export function foldAuthoredPrs(
  previous: readonly AuthoredPrRow[],
  poll: {
    account: string
    now: number
    confirmed: ReadonlyMap<ReviewRequestKey, AuthoredConfirmResult>
  }
): { rows: AuthoredPrRow[]; partial: boolean } {
  const before = new Map(previous.map((row) => [row.key, row]))
  const rows: AuthoredPrRow[] = []
  let partial = false
  for (const [key, result] of poll.confirmed) {
    const old = before.get(key)
    if (result.kind === 'ok') {
      if (result.pr.state !== 'OPEN') {
        continue
      }
      const { pr } = result
      rows.push({
        key,
        account: poll.account,
        title: pr.title,
        url: pr.url,
        isDraft: pr.isDraft,
        checks: pr.checks,
        review: pr.review,
        updatedAt: pr.updatedAt,
        checkedAt: poll.now
      })
      continue
    }
    partial = true
    if (old) {
      rows.push(result.kind === 'denied' ? { ...old, unverifiable: true } : old)
    }
  }
  // A listed row the poll never confirmed (a failed batch) stays as it was.
  for (const row of previous) {
    if (!poll.confirmed.has(row.key)) {
      partial = true
      rows.push(row)
    }
  }
  return { rows, partial }
}
