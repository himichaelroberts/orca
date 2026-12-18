import { expect, it } from 'vitest'
import { mapAuthoredPr } from './review-inbox-gh-authored'

const RAW = {
  title: 'Add retries',
  url: 'https://github.com/example/repo/pull/9',
  state: 'OPEN',
  isDraft: true,
  updatedAt: '2026-12-17T15:00:00Z',
  reviewDecision: 'CHANGES_REQUESTED',
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'ERROR' } } }] }
}

it('reads checks and review decision, and a PR without either still confirms', () => {
  expect(mapAuthoredPr(RAW)).toEqual({
    kind: 'ok',
    pr: {
      title: 'Add retries',
      url: 'https://github.com/example/repo/pull/9',
      state: 'OPEN',
      isDraft: true,
      updatedAt: Date.UTC(2026, 11, 17, 15),
      checks: 'failing',
      review: 'changes-requested'
    }
  })
  const bare = mapAuthoredPr({
    ...RAW,
    reviewDecision: null,
    commits: { nodes: [{ commit: { statusCheckRollup: null } }] }
  })
  expect(bare).toMatchObject({ kind: 'ok', pr: { checks: 'none', review: 'none' } })
  expect(mapAuthoredPr({ ...RAW, commits: null })).toMatchObject({ pr: { checks: 'none' } })
})
