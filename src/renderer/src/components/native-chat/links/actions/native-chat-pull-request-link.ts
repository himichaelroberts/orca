import type { ItemDialogTab } from '@/components/github/github-work-item-identity'
import { isDefaultGitHubHost } from '../../../../../../shared/github/repositories/repository-identity-key'
import { getGitRemoteProviderIdentity } from '../../../../../../shared/project/host-setup/project-host-setup-projection'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { GitHubWorkItem } from '../../../../../../shared/github/work-items/work-item-types'
import { getRepoIdFromWorktreeId } from '../../../../../../shared/worktree/id'
import { canUseGitHubRepoContext } from '@/lib/work-items/github/github-source-runtime-context'
import { getTaskPageRepoSourceContext } from '@/lib/work-items/task-repo-source-context'
import type { AppState } from '@/store/types'

export type GitHubPullRequestLink = {
  owner: string
  repo: string
  number: number
  /** Canonical `https://github.com/<owner>/<repo>/pull/<n>`, the id Orca's PR rows use. */
  url: string
  initialTab: ItemDialogTab
}

const SLUG_SEGMENT = /^[\w.-]+$/

/** A github.com pull request URL, or a page under it; null for anything else. */
export function parseGitHubPullRequestLink(href: string): GitHubPullRequestLink | null {
  let parsed: URL
  try {
    parsed = new URL(href.trim())
  } catch {
    return null
  }
  const host = parsed.hostname.toLowerCase()
  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    (host !== 'github.com' && host !== 'www.github.com') ||
    parsed.port
  ) {
    return null
  }
  const [owner, repo, kind, number, tail] = parsed.pathname.split('/').filter(Boolean)
  if (
    !owner ||
    !repo ||
    kind !== 'pull' ||
    !number ||
    !SLUG_SEGMENT.test(owner) ||
    !SLUG_SEGMENT.test(repo) ||
    !/^[1-9]\d*$/.test(number)
  ) {
    return null
  }
  return {
    owner,
    repo,
    number: Number(number),
    url: `https://github.com/${owner}/${repo}/pull/${number}`,
    initialTab:
      tail === 'files' || tail === 'changes'
        ? 'files'
        : tail === 'checks'
          ? 'checks'
          : 'conversation'
  }
}

function repoNamesPullRequestRepo(repo: Repo, link: GitHubPullRequestLink): boolean {
  // Both the checkout's own remote and its fork parent: a fork's PRs and upstream's both belong here.
  return [getGitRemoteProviderIdentity(repo), repo.upstream].some(
    (identity) =>
      !!identity &&
      isDefaultGitHubHost(identity.host) &&
      identity.owner.toLowerCase() === link.owner.toLowerCase() &&
      identity.repo.toLowerCase() === link.repo.toLowerCase()
  )
}

/** The repo Orca knows for this PR, preferring the chat's own repo when it matches. */
export function findRepoForGitHubPullRequest(
  repos: readonly Repo[],
  preferredRepoId: string | null,
  link: GitHubPullRequestLink
): Repo | null {
  const preferred = preferredRepoId ? repos.find((repo) => repo.id === preferredRepoId) : undefined
  if (preferred && repoNamesPullRequestRepo(preferred, link)) {
    return preferred
  }
  return repos.find((repo) => repoNamesPullRequestRepo(repo, link)) ?? null
}

/** Opens the PR in Orca's pull request page; false when no known repo owns it, so the caller falls back. */
export function openGitHubPullRequestLinkInOrca(
  state: Pick<AppState, 'repos' | 'openTaskPage'>,
  worktreeId: string | null,
  href: string
): boolean {
  const link = parseGitHubPullRequestLink(href)
  if (!link) {
    return false
  }
  const repo = findRepoForGitHubPullRequest(
    state.repos,
    worktreeId ? getRepoIdFromWorktreeId(worktreeId) : null,
    link
  )
  const sourceContext = getTaskPageRepoSourceContext(repo, 'github')
  if (!repo || !canUseGitHubRepoContext(repo.path, sourceContext)) {
    return false
  }
  // Title and state are placeholders: the page replaces them with fetched details.
  const workItem: GitHubWorkItem = {
    id: link.url,
    type: 'pr',
    number: link.number,
    title: `${link.owner}/${link.repo}#${link.number}`,
    state: 'open',
    url: link.url,
    labels: [],
    updatedAt: new Date().toISOString(),
    author: null,
    repoId: repo.id
  }
  try {
    state.openTaskPage({
      taskSource: 'github',
      preselectedRepoId: repo.id,
      openGitHubWorkItem: workItem,
      openGitHubSourceContext: sourceContext,
      openGitHubInitialTab: link.initialTab
    })
  } catch (error) {
    console.error('[native-chat] could not open pull request page', error)
    return false
  }
  return true
}
