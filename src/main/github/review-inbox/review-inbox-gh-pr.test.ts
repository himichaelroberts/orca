import { expect, it } from 'vitest'
import { mapReviewInboxPr } from './review-inbox-gh-pr'

const RAW = {
  title: 'Fix retries',
  url: 'https://github.com/example/repo/pull/7',
  state: 'OPEN',
  isDraft: false,
  reviewRequests: { nodes: [] },
  latestReviews: { nodes: [] },
  timelineItems: { nodes: [] }
}

it('reads the PR author, and a deleted author does not fail the confirm', () => {
  const read = (author: unknown) => {
    const result = mapReviewInboxPr({ ...RAW, author })
    return result.kind === 'ok' ? result.pr.author : result.kind
  }
  expect(read({ login: 'octo-dev' })).toBe('octo-dev')
  expect(read(null)).toBeNull()
  expect(read(undefined)).toBeNull()
})
