import { describe, expect, it, vi } from 'vitest'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import { composeWorktreeId } from '../../../../../../shared/worktree/id'
import {
  findRepoForGitHubPullRequest,
  openGitHubPullRequestLinkInOrca,
  parseGitHubPullRequestLink
} from './native-chat-pull-request-link'

function repo(id: string, remoteUrl: string | null, upstream?: Repo['upstream']): Repo {
  return {
    id,
    path: `/src/${id}`,
    displayName: id,
    badgeColor: '#000',
    addedAt: 0,
    ...(remoteUrl
      ? { gitRemoteIdentity: { canonicalKey: '', remoteName: 'origin', remoteUrl } }
      : {}),
    ...(upstream ? { upstream } : {})
  }
}

const fork = repo('fork', 'https://github.com/me/orca.git', { owner: 'stablyai', repo: 'orca' })
const upstreamClone = repo('upstream', 'git@github.com:stablyai/orca.git')
const unrelated = repo('other', 'https://github.com/me/other.git')
const folder = repo('folder', null)

describe('parseGitHubPullRequestLink', () => {
  it.each([
    ['https://github.com/stablyai/orca/pull/42', 'conversation'],
    ['https://www.github.com/stablyai/orca/pull/42/', 'conversation'],
    ['https://github.com/stablyai/orca/pull/42#issuecomment-1', 'conversation'],
    ['https://github.com/stablyai/orca/pull/42/commits/abc123', 'conversation'],
    ['https://github.com/stablyai/orca/pull/42/files#diff-1', 'files'],
    ['https://github.com/stablyai/orca/pull/42/changes', 'files'],
    ['https://github.com/stablyai/orca/pull/42/checks?check_run_id=9', 'checks']
  ])('reads %s', (href, initialTab) => {
    expect(parseGitHubPullRequestLink(href)).toEqual({
      owner: 'stablyai',
      repo: 'orca',
      number: 42,
      url: 'https://github.com/stablyai/orca/pull/42',
      initialTab
    })
  })

  it.each([
    'https://github.com/stablyai/orca/pulls',
    'https://github.com/stablyai/orca/pull/new/branch',
    'https://github.com/stablyai/orca/pull/0',
    'https://github.com/stablyai/orca/issues/42',
    'https://gitlab.com/stablyai/orca/pull/42',
    'https://github.example.com/stablyai/orca/pull/42',
    'https://github.com:8443/stablyai/orca/pull/42',
    'stablyai/orca#42',
    'not a url'
  ])('rejects %s', (href) => {
    expect(parseGitHubPullRequestLink(href)).toBeNull()
  })
})

describe('findRepoForGitHubPullRequest', () => {
  const link = (href: string) => parseGitHubPullRequestLink(href)!
  const repos = [unrelated, folder, upstreamClone, fork]

  it('matches a fork checkout by its own remote, case-insensitively', () => {
    expect(
      findRepoForGitHubPullRequest(repos, null, link('https://github.com/ME/Orca/pull/1'))?.id
    ).toBe('fork')
  })

  it("prefers the chat's repo when it also names the PR's repo", () => {
    const upstreamPr = link('https://github.com/stablyai/orca/pull/1')
    expect(findRepoForGitHubPullRequest(repos, null, upstreamPr)?.id).toBe('upstream')
    expect(findRepoForGitHubPullRequest(repos, 'fork', upstreamPr)?.id).toBe('fork')
    expect(findRepoForGitHubPullRequest(repos, 'other', upstreamPr)?.id).toBe('upstream')
  })

  it('finds nothing for a repo Orca does not know', () => {
    expect(
      findRepoForGitHubPullRequest(repos, 'fork', link('https://github.com/x/y/pull/1'))
    ).toBeNull()
  })
})

describe('openGitHubPullRequestLinkInOrca', () => {
  it('opens the PR page for the matching repo at the linked tab', () => {
    const openTaskPage = vi.fn()
    const opened = openGitHubPullRequestLinkInOrca(
      { repos: [upstreamClone, fork], openTaskPage },
      composeWorktreeId('fork', '/src/fork-wt'),
      'https://github.com/stablyai/orca/pull/7/files'
    )
    expect(opened).toBe(true)
    expect(openTaskPage).toHaveBeenCalledWith(
      expect.objectContaining({
        taskSource: 'github',
        preselectedRepoId: 'fork',
        openGitHubInitialTab: 'files',
        openGitHubWorkItem: expect.objectContaining({
          id: 'https://github.com/stablyai/orca/pull/7',
          url: 'https://github.com/stablyai/orca/pull/7',
          type: 'pr',
          number: 7,
          repoId: 'fork'
        })
      })
    )
  })

  it('leaves unknown repos, non-PR links and failed opens to the caller', () => {
    const openTaskPage = vi.fn()
    const state = { repos: [fork], openTaskPage }
    expect(openGitHubPullRequestLinkInOrca(state, null, 'https://github.com/x/y/pull/1')).toBe(
      false
    )
    expect(openGitHubPullRequestLinkInOrca(state, null, 'https://github.com/me/orca')).toBe(false)
    expect(openTaskPage).not.toHaveBeenCalled()
    const throwing = {
      repos: [fork],
      openTaskPage: () => {
        throw new Error('boom')
      }
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(
      openGitHubPullRequestLinkInOrca(throwing, null, 'https://github.com/me/orca/pull/1')
    ).toBe(false)
  })
})
