import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { PullRequestDeepLink } from '../../../../../shared/github/pull-request-deep-link'

const toastError = vi.hoisted(() => vi.fn())
const openAppHttpLink = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError } }))
vi.mock('@/lib/browser/navigation/app-http-link-open', () => ({ openAppHttpLink }))

import {
  findRepoForPullRequestLink,
  openPullRequestDeepLink,
  showUnresolvedPullRequestToast
} from './pull-request-deep-link-open'

function repo(id: string, remote: string | null, extra: Partial<Repo> = {}): Repo {
  return {
    id,
    path: `/src/${id}`,
    displayName: id,
    badgeColor: '#000',
    addedAt: 0,
    kind: 'git',
    ...(remote
      ? {
          gitRemoteIdentity: {
            canonicalKey: `github.com/${remote}`,
            remoteName: 'origin',
            remoteUrl: `https://github.com/${remote}.git`
          }
        }
      : {}),
    ...extra
  }
}

// The paired stock server's row for the fork checkout: origin is upstream, no fork parent, hidden.
const serverOrca = repo('f1856a26', 'stablyai/orca', {
  upstream: null,
  hiddenAt: 1797225229527,
  executionHostId: 'runtime:env-1'
})
const forkClone = repo('fork', 'himichaelroberts/orca', {
  upstream: { owner: 'stablyai', repo: 'orca' }
})
const unrelated = repo('trove', 'trufflesecurity/trove')
const folder = repo('notes', null, { kind: 'folder' })

const forkPr: PullRequestDeepLink = {
  owner: 'himichaelroberts',
  repo: 'orca',
  number: 4,
  tab: 'checks'
}

describe('findRepoForPullRequestLink', () => {
  it("opens a fork's PR through a hidden paired-server clone of upstream", () => {
    expect(findRepoForPullRequestLink([unrelated, folder, serverOrca], forkPr)).toEqual({
      repo: serverOrca,
      exact: false
    })
  })

  it('prefers a repo whose own remotes name the PR repo, then the chat repo and host', () => {
    expect(findRepoForPullRequestLink([serverOrca, forkClone], forkPr)?.repo).toBe(forkClone)
    const upstreamPr = { ...forkPr, owner: 'stablyai' }
    // Both name stablyai/orca exactly (origin, fork parent); the chat's own repo wins.
    expect(
      findRepoForPullRequestLink([forkClone, serverOrca], upstreamPr, { repoId: serverOrca.id })
        ?.repo
    ).toBe(serverOrca)
    expect(
      findRepoForPullRequestLink([forkClone, serverOrca], upstreamPr, { hostId: 'runtime:env-1' })
        ?.repo
    ).toBe(serverOrca)
  })

  it('finds nothing when no GitHub repo carries that name', () => {
    expect(
      findRepoForPullRequestLink([unrelated, folder, serverOrca], { ...forkPr, repo: 'other' })
    ).toBeNull()
  })
})

describe('openPullRequestDeepLink', () => {
  beforeEach(() => toastError.mockReset())

  it('opens the PR page on the matched row, reading the PR from the link', () => {
    const openTaskPage = vi.fn()
    expect(openPullRequestDeepLink({ repos: [serverOrca], openTaskPage }, forkPr)).toBe(true)
    const [[page]] = openTaskPage.mock.calls
    expect(page).toMatchObject({
      taskSource: 'github',
      preselectedRepoId: serverOrca.id,
      openGitHubInitialTab: 'checks',
      openGitHubWorkItem: {
        url: 'https://github.com/himichaelroberts/orca/pull/4',
        number: 4,
        repoId: serverOrca.id,
        repoHostId: 'runtime:env-1',
        prRepo: { host: 'github.com', owner: 'himichaelroberts', repo: 'orca' }
      }
    })
  })

  it('explains an unknown PR with a way to GitHub instead of doing nothing', () => {
    const openTaskPage = vi.fn()
    expect(openPullRequestDeepLink({ repos: [unrelated], openTaskPage }, forkPr)).toBe(false)
    showUnresolvedPullRequestToast(forkPr)
    expect(openTaskPage).not.toHaveBeenCalled()
    const [[, options]] = toastError.mock.calls
    options.action.onClick()
    expect(openAppHttpLink).toHaveBeenCalledWith(
      'https://github.com/himichaelroberts/orca/pull/4/checks'
    )
  })
})
