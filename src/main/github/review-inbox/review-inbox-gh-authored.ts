// An authored PR as GitHub's GraphQL returns it: state, draft, combined checks and review decision only.
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import type {
  AuthoredPrChecks,
  AuthoredPrReview
} from '../../../shared/github/review-inbox/review-inbox-types'
import type { AuthoredConfirmResult } from './review-inbox-source'

export const AUTHORED_PR_FRAGMENT_NAME = 'AuthoredPr'
// The rollup's single state, not its contexts: fifty aliased PRs stay one cheap query.
export const AUTHORED_PR_FRAGMENT = `fragment AuthoredPr on PullRequest {
  title url state isDraft updatedAt reviewDecision
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}`

const authoredSchema = lazyZodSchema(() =>
  z.object({
    title: z.string(),
    url: z.string(),
    state: z.enum(['OPEN', 'CLOSED', 'MERGED']),
    isDraft: z.boolean(),
    updatedAt: z.string(),
    reviewDecision: z.string().nullish(),
    commits: z
      .object({
        nodes: z.array(
          z
            .object({
              commit: z.object({
                statusCheckRollup: z.object({ state: z.string() }).nullish()
              })
            })
            .nullable()
        )
      })
      .nullish()
  })
)

function checksOf(state: string | undefined): AuthoredPrChecks {
  switch (state) {
    case 'SUCCESS':
      return 'passing'
    case 'FAILURE':
    case 'ERROR':
      return 'failing'
    case 'PENDING':
    case 'EXPECTED':
      return 'pending'
    case undefined:
    default:
      return 'none'
  }
}

function reviewOf(decision: string | null | undefined): AuthoredPrReview {
  switch (decision) {
    case 'APPROVED':
      return 'approved'
    case 'CHANGES_REQUESTED':
      return 'changes-requested'
    case 'REVIEW_REQUIRED':
      return 'review-required'
    case null:
    case undefined:
    default:
      return 'none'
  }
}

export function mapAuthoredPr(raw: unknown): AuthoredConfirmResult {
  const parsed = authoredSchema.safeParse(raw)
  const updatedAt = parsed.success ? Date.parse(parsed.data.updatedAt) : Number.NaN
  if (!parsed.success || !Number.isFinite(updatedAt)) {
    return { kind: 'error' }
  }
  const pr = parsed.data
  return {
    kind: 'ok',
    pr: {
      title: pr.title,
      url: pr.url,
      state: pr.state,
      isDraft: pr.isDraft,
      updatedAt,
      checks: checksOf(pr.commits?.nodes.at(-1)?.commit.statusCheckRollup?.state),
      review: reviewOf(pr.reviewDecision)
    }
  }
}
