import { useAppStore } from '@/store/index'
import { lookupGitHubWorkItemDetailsForSource } from '../github-work-item-source-lookup'
import { resolveGitHubRepoOperationOwner } from '../github-source-runtime-context'
import {
  resolvePullRequestDeepLink,
  type PullRequestLinkPreference
} from '../pull-request-deep-link-open'
import {
  normalizeGhAccountBinding,
  type GhAccountBinding
} from '../../../../../../shared/github/accounts/account-binding'
import { prPageSnapshotKey } from '../../../../../../shared/github/pull-requests/pr-page-snapshot'
import type { PullRequestDeepLink } from '../../../../../../shared/github/pull-request-deep-link'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { GitHubRepositoryIdentity } from '../../../../../../shared/github/repositories/repository-identity'
import type { TaskSourceContext } from '../../../../../../shared/work-items/task-source-context'
import type { GitHubWorkItemDetails } from '../../../../../../shared/github/work-items/work-item-types'
import { createPrefetchScheduler, type PrefetchPriority } from './prefetch-scheduler'
import {
  isPrPageReadInFlight,
  peekPrPageSnapshot,
  readPrPageDetailsOnce
} from './pr-page-snapshots'

/** A prefetched copy this recent opens the page with no request at all. */
export const PR_PAGE_PREFETCH_FRESH_MS = 60_000
// Why: one PR page read is ~8 gh calls (about 5 GraphQL, 3 REST); keep well clear of the hourly budget.
const GRAPHQL_FLOOR = 1000
const CORE_FLOOR = 1000
// Why: a chip that stays on screen, or scrolls back, is not reread for this long; hovering is intent.
const VISIBLE_REREAD_MS = 5 * 60_000
const RATE_LIMIT_RECHECK_MS = 60_000

/** The disk and session key for a PR page: GitHub host, where gh runs, which account, and the PR. */
export function prPageSnapshotKeyFor(args: {
  repository: Pick<GitHubRepositoryIdentity, 'owner' | 'repo'> & { host?: string }
  number: number
  target: RuntimeClientTarget
  expectedGhAccount: GhAccountBinding | null | undefined
}): string {
  return prPageSnapshotKey({
    githubHost: args.repository.host ?? 'github.com',
    execution: args.target.kind === 'environment' ? `env:${args.target.environmentId}` : 'local',
    account: args.expectedGhAccount
      ? `${args.expectedGhAccount.host}:${args.expectedGhAccount.user}`
      : 'ambient',
    owner: args.repository.owner,
    repo: args.repository.repo,
    number: args.number
  })
}

/** The page's own operation owner (useGitHubOperationOwner), read outside React. */
function operationOwner(args: {
  repoId: string
  repoPath: string
  sourceContext: TaskSourceContext | null
}): { target: RuntimeClientTarget; expectedGhAccount: GhAccountBinding | null | undefined } {
  const { repo, target } = resolveGitHubRepoOperationOwner(useAppStore.getState(), args)
  return {
    target,
    expectedGhAccount: !repo
      ? undefined
      : repo.ghAccount !== undefined
        ? (normalizeGhAccountBinding(repo.ghAccount) ?? undefined)
        : null
  }
}

let rateLimitCheck: { at: number; ok: Promise<boolean> } | null = null
function graphqlBudgetAllowsPrefetch(): Promise<boolean> {
  const now = Date.now()
  if (!rateLimitCheck || now - rateLimitCheck.at > RATE_LIMIT_RECHECK_MS) {
    const rateLimit = typeof window === 'undefined' ? undefined : window.api?.gh?.rateLimit
    rateLimitCheck = {
      at: now,
      // Unknown budget (no gh, an error) leaves the decision to main's own rate-limit guards.
      ok: rateLimit
        ? rateLimit()
            .then(
              (result) =>
                !result.ok ||
                (result.snapshot.graphql.remaining >= GRAPHQL_FLOOR &&
                  result.snapshot.core.remaining >= CORE_FLOOR)
            )
            .catch(() => true)
        : Promise.resolve(true)
    }
  }
  return rateLimitCheck.ok
}

export function isPrPageSnapshotFresh(key: string, now = Date.now()): boolean {
  const snapshot = peekPrPageSnapshot(key)
  return (
    isPrPageReadInFlight(key) ||
    (snapshot?.source === 'session' && now - snapshot.fetchedAt < PR_PAGE_PREFETCH_FRESH_MS)
  )
}

const scheduler = createPrefetchScheduler({
  concurrency: 2,
  minIntervalMs: { visible: VISIBLE_REREAD_MS, hover: PR_PAGE_PREFETCH_FRESH_MS },
  maxQueued: 12,
  canSpend: graphqlBudgetAllowsPrefetch,
  isFresh: (key) => isPrPageSnapshotFresh(key)
})

/** The key and read a PR link's page would use when opened from here; null when no repo carries it. */
export function resolvePullRequestPagePrefetch(
  link: PullRequestDeepLink,
  preference?: PullRequestLinkPreference
): { key: string; load: () => Promise<GitHubWorkItemDetails | null> } | null {
  const resolved = resolvePullRequestDeepLink(useAppStore.getState().repos, link, preference)
  if (!resolved) {
    return null
  }
  const { repo, sourceContext } = resolved
  const owner = operationOwner({ repoId: repo.id, repoPath: repo.path, sourceContext })
  const repository = { host: 'github.com', owner: link.owner, repo: link.repo }
  return {
    key: prPageSnapshotKeyFor({ repository, number: link.number, ...owner }),
    load: () =>
      lookupGitHubWorkItemDetailsForSource({
        repoPath: repo.path,
        repoId: repo.id,
        sourceContext,
        number: link.number,
        type: 'pr',
        ownerRepo: repository,
        target: owner.target,
        expectedGhAccount: owner.expectedGhAccount
      })
  }
}

/** Reads a visible or hovered PR link's page data in the background; release when it leaves view. */
export function requestPullRequestPagePrefetch(
  link: PullRequestDeepLink,
  {
    priority = 'visible',
    preference
  }: {
    priority?: PrefetchPriority
    preference?: PullRequestLinkPreference
  } = {}
): () => void {
  const prefetch = resolvePullRequestPagePrefetch(link, preference)
  if (!prefetch) {
    return () => {}
  }
  return scheduler.request(
    prefetch.key,
    () => readPrPageDetailsOnce(prefetch.key, prefetch.load),
    priority
  )
}
