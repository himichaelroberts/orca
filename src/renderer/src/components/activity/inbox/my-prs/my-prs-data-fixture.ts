// Fictional authored PRs for fixtures and screenshots; no real names or repos.
import {
  reviewRequestKey,
  type AuthoredPrRow
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { FIXTURE_NOW } from '../reviews/review-inbox-data-fixture'

const MIN = 60_000
const HOUR = 60 * MIN

function authored(
  repo: string,
  number: number,
  title: string,
  patch: Partial<AuthoredPrRow>
): AuthoredPrRow {
  const [owner, name] = repo.split('/')
  return {
    key: reviewRequestKey(owner, name, number),
    account: 'you',
    title,
    url: `https://github.com/${repo}/pull/${number}`,
    isDraft: false,
    checks: 'passing',
    review: 'review-required',
    updatedAt: FIXTURE_NOW - HOUR,
    checkedAt: FIXTURE_NOW - MIN,
    ...patch
  }
}

export const MY_PR_FIXTURE_ROWS = [
  authored('acme/payments-api', 491, 'Retry ledger writes with backoff', {
    checks: 'failing',
    review: 'changes-requested',
    updatedAt: FIXTURE_NOW - 12 * MIN
  }),
  authored('acme/web-console', 1222, 'Add CSV export to the audit log', {
    review: 'approved',
    updatedAt: FIXTURE_NOW - 45 * MIN
  }),
  authored('acme/infra', 95, 'Split the staging state file', {
    isDraft: true,
    checks: 'pending',
    review: 'none',
    updatedAt: FIXTURE_NOW - 3 * HOUR
  }),
  authored('acme/docs', 310, 'Document the retry budget', {
    checks: 'none',
    updatedAt: FIXTURE_NOW - 26 * HOUR
  }),
  authored('acme/legacy-sync', 17, 'Remove the v1 webhook route', {
    unverifiable: true,
    updatedAt: FIXTURE_NOW - 4 * 24 * HOUR
  })
]
