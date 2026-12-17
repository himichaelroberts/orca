import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { isDefaultGitHubHost } from '../../../../../shared/github/repositories/repository-identity-key'
import { getGitRemoteProviderIdentity } from '../../../../../shared/project/host-setup/project-host-setup-projection'
import {
  pullRequestDeepLinkGitHubUrl,
  type PullRequestDeepLink
} from '../../../../../shared/github/pull-request-deep-link'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { canUseGitHubRepoContext } from './github-source-runtime-context'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { getTaskPageRepoSourceContext } from '../task-repo-source-context'
import type { AppState } from '@/store/types'
import type { TaskSourceContext } from '../../../../../shared/work-items/task-source-context'

/** Where the link was clicked: its chat's repo and host win ties. */
export type PullRequestLinkPreference = {
  repoId?: string | null
  hostId?: string | null
}

export type PullRequestRepoMatch = {
  repo: Repo
  /** False when only the repo name matches: a fork sibling whose own remotes do not name the PR's repo. */
  exact: boolean
}

function githubIdentities(repo: Repo): { owner: string; repo: string }[] {
  return [getGitRemoteProviderIdentity(repo), repo.upstream].flatMap((identity) =>
    identity && isDefaultGitHubHost(identity.host) ? [identity] : []
  )
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * The repo whose GitHub context opens this PR, hidden and paired-host rows included. The page reads
 * the PR by the link's own owner/repo, so the row only supplies host and gh context: a clone of
 * upstream opens its fork's PRs, though Orca records only the clone's origin and fork parent.
 */
export function findRepoForPullRequestLink(
  repos: readonly Repo[],
  link: Pick<PullRequestDeepLink, 'owner' | 'repo'>,
  preference: PullRequestLinkPreference = {}
): PullRequestRepoMatch | null {
  let best: { match: PullRequestRepoMatch; rank: number } | null = null
  for (const repo of repos) {
    const identities = githubIdentities(repo)
    const exact = identities.some(
      (identity) => sameName(identity.owner, link.owner) && sameName(identity.repo, link.repo)
    )
    if (!exact && !identities.some((identity) => sameName(identity.repo, link.repo))) {
      continue
    }
    const rank =
      (exact ? 0 : 4) +
      (preference.repoId && repo.id === preference.repoId ? 0 : 2) +
      (preference.hostId && getRepoExecutionHostId(repo) === preference.hostId ? 0 : 1)
    if (!best || rank < best.rank) {
      best = { match: { repo, exact }, rank }
    }
  }
  return best?.match ?? null
}

export type PullRequestDeepLinkTarget = {
  repo: Repo
  sourceContext: TaskSourceContext | null
  workItem: GitHubWorkItem
}

/** The repo, gh context and placeholder item that open this PR; null when no known repo can carry it. */
export function resolvePullRequestDeepLink(
  repos: readonly Repo[],
  link: PullRequestDeepLink,
  preference: PullRequestLinkPreference = {}
): PullRequestDeepLinkTarget | null {
  const repo = findRepoForPullRequestLink(repos, link, preference)?.repo
  const sourceContext = getTaskPageRepoSourceContext(repo, 'github')
  if (!repo || !canUseGitHubRepoContext(repo.path, sourceContext)) {
    return null
  }
  const url = `https://github.com/${link.owner}/${link.repo}/pull/${link.number}`
  // Title and state are placeholders: the page replaces them with fetched details.
  const workItem: GitHubWorkItem = {
    id: url,
    type: 'pr',
    number: link.number,
    title: `${link.owner}/${link.repo}#${link.number}`,
    state: 'open',
    url,
    labels: [],
    updatedAt: new Date().toISOString(),
    author: null,
    repoId: repo.id,
    repoHostId: getRepoExecutionHostId(repo),
    prRepo: { host: 'github.com', owner: link.owner, repo: link.repo }
  }
  return { repo, sourceContext, workItem }
}

/** Opens the PR page; false when no known repo can carry it, so the caller explains or falls back. */
export function openPullRequestDeepLink(
  state: Pick<AppState, 'repos' | 'openTaskPage'>,
  link: PullRequestDeepLink,
  preference: PullRequestLinkPreference = {}
): boolean {
  const target = resolvePullRequestDeepLink(state.repos, link, preference)
  if (!target) {
    return false
  }
  try {
    state.openTaskPage({
      taskSource: 'github',
      preselectedRepoId: target.repo.id,
      openGitHubWorkItem: target.workItem,
      openGitHubSourceContext: target.sourceContext,
      openGitHubInitialTab: link.tab
    })
  } catch (error) {
    console.error('[pull-request-link] could not open pull request page', error)
    return false
  }
  return true
}

export function showUnresolvedPullRequestToast(link: PullRequestDeepLink): void {
  toast.error(
    translate('pullRequestLink.unresolved', "Orca can't open {{name}}", {
      name: `${link.owner}/${link.repo}#${link.number}`
    }),
    {
      description: translate(
        'pullRequestLink.unresolvedDescription',
        'No project here or on a paired server has a GitHub remote for {{repo}}.',
        { repo: `${link.owner}/${link.repo}` }
      ),
      action: {
        label: translate('pullRequestLink.openOnGitHub', 'Open on GitHub'),
        onClick: () => void openAppHttpLink(pullRequestDeepLinkGitHubUrl(link))
      }
    }
  )
}
