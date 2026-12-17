import { expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { PullRequestDeepLink } from '../../../../../shared/github/pull-request-deep-link'
import {
  openPullRequestSlideOut,
  openPullRequestSlideOutFullPage,
  readPullRequestSlideOut
} from './pull-request-slide-out-store'

const fork: Repo = {
  id: 'fork',
  path: '/src/fork',
  displayName: 'fork',
  badgeColor: '#000',
  addedAt: 0,
  kind: 'git',
  gitRemoteIdentity: {
    canonicalKey: 'github.com/himichaelroberts/orca',
    remoteName: 'origin',
    remoteUrl: 'https://github.com/himichaelroberts/orca.git'
  }
}
const pr: PullRequestDeepLink = {
  owner: 'himichaelroberts',
  repo: 'orca',
  number: 12,
  tab: 'checks'
}

it('shows the PR the full page would, and Open full page swaps the panel for that page', () => {
  expect(openPullRequestSlideOut({ repos: [] }, pr)).toBe(false)
  expect(readPullRequestSlideOut()).toBeNull()

  expect(openPullRequestSlideOut({ repos: [fork] }, pr, { repoId: 'fork' })).toBe(true)
  expect(readPullRequestSlideOut()).toMatchObject({
    repo: { id: 'fork' },
    link: pr,
    workItem: { url: 'https://github.com/himichaelroberts/orca/pull/12', repoId: 'fork' }
  })

  const openTaskPage = vi.fn()
  expect(openPullRequestSlideOutFullPage({ repos: [fork], openTaskPage })).toBe(true)
  expect(readPullRequestSlideOut()).toBeNull()
  expect(openTaskPage).toHaveBeenCalledWith(
    expect.objectContaining({
      preselectedRepoId: 'fork',
      openGitHubInitialTab: 'checks',
      openGitHubWorkItem: expect.objectContaining({ number: 12 })
    })
  )
})
