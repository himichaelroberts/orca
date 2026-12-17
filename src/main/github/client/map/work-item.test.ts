import { describe, expect, it } from 'vitest'
import {
  matchesGitHubWorkItemTarget,
  resolveGitHubWorkItemTarget
} from '../../../../shared/github/work-items/work-item-target'
import { getGitHubPRReviewerSections } from '../../../../shared/github/pull-requests/pr-reviewer-display'
import { mapIssueWorkItem, mapPullRequestWorkItem } from './work-item'

const issue = {
  number: 5,
  title: 't',
  state: 'open',
  html_url: 'https://github.example.com/o/r/issues/5'
}

describe('mapIssueWorkItem', () => {
  it('addresses a GHES issue through the API host that read it', () => {
    const item = mapIssueWorkItem(issue, { host: 'git.example.com', owner: 'o', repo: 'r' })
    const target = resolveGitHubWorkItemTarget(item)
    expect(target?.repository).toEqual({ host: 'git.example.com', owner: 'o', repo: 'r' })
    expect(target && matchesGitHubWorkItemTarget(item, target)).toBe(true)
  })

  it('leaves dotcom and host-less reads addressed by their URL', () => {
    expect(mapIssueWorkItem(issue, { host: 'github.com', owner: 'o', repo: 'r' }).apiHost).toBe(
      undefined
    )
    expect(mapIssueWorkItem(issue, { owner: 'o', repo: 'r' }).apiHost).toBe(undefined)
  })
})

describe('mapPullRequestWorkItem reviewers', () => {
  const team = { kind: 'team', org: 'acme', slug: 'platform', login: 'acme/platform' }
  const pr = { number: 9, title: 't', state: 'OPEN', url: 'https://github.com/acme/web/pull/9' }
  const repo = { owner: 'acme', repo: 'web' }

  it('keeps team requests from every shape GitHub sends', () => {
    const shapes = [
      // GraphQL search and preview nodes
      {
        reviewRequests: [
          { requestedReviewer: { __typename: 'User', login: 'dana', avatarUrl: 'a' } },
          {
            requestedReviewer: {
              __typename: 'Team',
              slug: 'platform',
              name: 'Platform',
              organization: { login: 'acme' }
            }
          }
        ]
      },
      // gh pr view --json reviewRequests
      {
        reviewRequests: [
          { __typename: 'User', login: 'dana' },
          { __typename: 'Team', name: 'Platform', slug: 'acme/platform' }
        ]
      },
      // REST pulls: teams carry only their slug; the org is the repo's owner
      {
        requested_reviewers: [{ login: 'dana' }],
        requested_teams: [{ slug: 'platform', name: 'Platform' }]
      }
    ]
    for (const shape of shapes) {
      const reviewers = mapPullRequestWorkItem({ ...pr, ...shape }, repo).reviewRequests ?? []
      expect(reviewers.map((reviewer) => reviewer.login)).toEqual(['dana', 'acme/platform'])
      expect(reviewers[1]).toMatchObject(team)
    }
  })

  it('keeps a re-requested reviewer in both the open requests and the review history', () => {
    // gh pr view --json: latestReviews drops a reviewer once re-requested; reviews keeps them.
    const mapped = mapPullRequestWorkItem(
      {
        ...pr,
        author: { login: 'owner' },
        headRefOid: 'head2',
        reviewRequests: [{ __typename: 'User', login: 'dana' }],
        latestReviews: [],
        reviews: [
          {
            author: { login: 'dana' },
            state: 'APPROVED',
            submittedAt: '2026-01-01T00:00:00Z',
            commit: { oid: 'head1' }
          },
          {
            author: { login: 'Dana' },
            state: 'COMMENTED',
            submittedAt: '2026-01-02T00:00:00Z',
            commit: { oid: 'head1' }
          },
          {
            author: { login: 'lee' },
            state: 'PENDING',
            submittedAt: null,
            commit: { oid: 'head2' }
          },
          {
            author: { login: 'owner' },
            state: 'COMMENTED',
            submittedAt: '2026-01-03T00:00:00Z',
            commit: { oid: 'head2' }
          }
        ]
      },
      repo
    )
    const { pending, history } = getGitHubPRReviewerSections(mapped)
    expect(pending).toMatchObject([{ login: 'dana', hasReviewed: true, isTeam: false }])
    expect(history).toEqual([
      expect.objectContaining({
        login: 'Dana',
        state: 'COMMENTED',
        onOlderCommit: true,
        isPending: true
      })
    ])
  })
})
