// A confirmed PR as GitHub's GraphQL returns it, mapped to what the reconciler reads.
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import type {
  ReviewConfirmResult,
  ReviewInboxReviewer,
  ReviewInboxTeam,
  ReviewInboxTimelineEvent
} from './review-inbox-source'

const REVIEWER = `__typename ... on User { login } ... on Bot { login } ... on Mannequin { login }
  ... on Team { slug organization { login } }`
export const PR_FRAGMENT = `fragment ReviewInboxPr on PullRequest {
  title url state isDraft author { login }
  reviewRequests(first: 100) { nodes { requestedReviewer { ${REVIEWER} } } }
  latestReviews(first: 100) { nodes { author { login } state submittedAt } }
  timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT], last: 20) {
    nodes {
      __typename
      ... on ReviewRequestedEvent { createdAt actor { __typename login } requestedReviewer { ${REVIEWER} } }
      ... on ReviewRequestRemovedEvent { createdAt actor { __typename login } requestedReviewer { ${REVIEWER} } }
    }
  }
}`

const reviewerSchema = lazyZodSchema(() =>
  z
    .object({
      __typename: z.string(),
      login: z.string().optional(),
      slug: z.string().optional(),
      organization: z.object({ login: z.string() }).nullish()
    })
    .nullable()
)

const prSchema = lazyZodSchema(() =>
  z.object({
    title: z.string(),
    url: z.string(),
    state: z.enum(['OPEN', 'CLOSED', 'MERGED']),
    isDraft: z.boolean(),
    author: z.object({ login: z.string() }).nullish(),
    reviewRequests: z.object({
      nodes: z.array(z.object({ requestedReviewer: reviewerSchema }).nullable())
    }),
    latestReviews: z.object({
      nodes: z.array(
        z
          .object({
            author: z.object({ login: z.string() }).nullable(),
            state: z.string(),
            submittedAt: z.string().nullable()
          })
          .nullable()
      )
    }),
    timelineItems: z.object({
      nodes: z.array(
        z
          .object({
            __typename: z.string(),
            createdAt: z.string().optional(),
            actor: z.object({ __typename: z.string(), login: z.string() }).nullish(),
            requestedReviewer: reviewerSchema.optional()
          })
          .nullable()
      )
    })
  })
)

function reviewerOf(value: z.infer<typeof reviewerSchema>): ReviewInboxReviewer {
  if (!value) {
    return null
  }
  if (value.__typename === 'Team') {
    const org = value.organization?.login
    return value.slug && org ? { kind: 'team', org, slug: value.slug } : null
  }
  return value.login ? { kind: 'user', login: value.login } : null
}

function epoch(value: string | null | undefined): number | null {
  const at = value ? Date.parse(value) : Number.NaN
  return Number.isFinite(at) ? at : null
}

export function mapReviewInboxPr(raw: unknown): ReviewConfirmResult {
  const parsed = prSchema.safeParse(raw)
  if (!parsed.success) {
    return { kind: 'error' }
  }
  const pr = parsed.data
  const requestedUsers: string[] = []
  const requestedTeams: ReviewInboxTeam[] = []
  for (const node of pr.reviewRequests.nodes) {
    const reviewer = reviewerOf(node?.requestedReviewer ?? null)
    if (reviewer?.kind === 'user') {
      requestedUsers.push(reviewer.login)
    } else if (reviewer?.kind === 'team') {
      requestedTeams.push({ org: reviewer.org, slug: reviewer.slug })
    }
  }
  const timeline: ReviewInboxTimelineEvent[] = []
  for (const node of pr.timelineItems.nodes) {
    const at = epoch(node?.createdAt)
    if (!node || at === null) {
      continue
    }
    const kind =
      node.__typename === 'ReviewRequestedEvent'
        ? 'requested'
        : node.__typename === 'ReviewRequestRemovedEvent'
          ? 'removed'
          : null
    if (!kind) {
      continue
    }
    timeline.push({
      kind,
      at,
      actor: node.actor
        ? {
            login: node.actor.login,
            isBot: node.actor.__typename === 'Bot' || node.actor.login.endsWith('[bot]')
          }
        : null,
      reviewer: reviewerOf(node.requestedReviewer ?? null)
    })
  }
  return {
    kind: 'ok',
    pr: {
      title: pr.title,
      url: pr.url,
      state: pr.state,
      isDraft: pr.isDraft,
      author: pr.author?.login ?? null,
      requestedUsers,
      requestedTeams,
      latestReviews: pr.latestReviews.nodes.flatMap((node) => {
        const at = epoch(node?.submittedAt)
        return node?.author && at !== null
          ? [{ login: node.author.login, state: node.state, at }]
          : []
      }),
      timeline
    }
  }
}
