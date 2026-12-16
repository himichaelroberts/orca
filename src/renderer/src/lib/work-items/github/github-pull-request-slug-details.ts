import type { GitHubWorkItemDetails } from '../../../../../shared/github/work-items/work-item-types'
import type { GitHubRepositoryIdentity as GitHubOwnerRepo } from '../../../../../shared/github/repositories/repository-identity'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  matchesGitHubWorkItemTarget,
  type GitHubWorkItemTarget
} from '../../../../../shared/github/work-items/work-item-target'
import { gitHubSlugApiForTarget } from '@/runtime/repository-github/github-slug-owner-api'

/**
 * A server reads a PR through a checkout only when the PR's repo is that checkout's origin or
 * upstream remote, so a fork's PR opened through a clone of upstream comes back empty (or, from a
 * host without exact targets, as origin's PR of that number). Read it by slug instead: the same
 * host first, then this computer's own `gh`. Files and checks need the checkout, so stay unavailable.
 */
export async function readPullRequestDetailsBySlug(
  target: RuntimeClientTarget,
  ownerRepo: GitHubOwnerRepo,
  number: number
): Promise<GitHubWorkItemDetails | null> {
  const resource: GitHubWorkItemTarget = { repository: ownerRepo, type: 'pr', number }
  const apis =
    target.kind === 'environment'
      ? [gitHubSlugApiForTarget(target), window.api.gh]
      : [window.api.gh]
  for (const api of apis) {
    try {
      const read = await api.projectWorkItemDetailsBySlug({
        owner: ownerRepo.owner,
        repo: ownerRepo.repo,
        ...(ownerRepo.host ? { host: ownerRepo.host } : {}),
        number,
        type: 'pr'
      })
      if (read.ok && matchesGitHubWorkItemTarget(read.details.item, resource)) {
        return { ...read.details, filesUnavailable: true }
      }
    } catch (error) {
      console.warn('[pull-request] slug read failed', error)
    }
  }
  return null
}

/** The exact read's answer when it is the addressed PR; otherwise the slug read. */
export async function withPullRequestSlugFallback(
  result: GitHubWorkItemDetails | null,
  target: RuntimeClientTarget,
  ownerRepo: GitHubOwnerRepo,
  number: number
): Promise<GitHubWorkItemDetails | null> {
  return result &&
    matchesGitHubWorkItemTarget(result.item, { repository: ownerRepo, type: 'pr', number })
    ? result
    : readPullRequestDetailsBySlug(target, ownerRepo, number)
}
