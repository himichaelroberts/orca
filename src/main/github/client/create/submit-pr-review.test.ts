import { beforeEach, expect, it, vi } from 'vitest'
import { ghExecFileAsync } from '../../../git/command-runner/hosted-cli/gh-exec-file'
import { submitPRReview } from './submit-pr-review'

vi.mock('../../../git/command-runner/hosted-cli/gh-exec-file', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ghExecFileAsync: vi.fn()
}))
vi.mock('../../repositories/github-api-repository', () => ({
  resolveGitHubRepoExecution: async () => ({
    ownerRepo: { owner: 'sample-org', repo: 'sample-repo' },
    ghOptions: {}
  })
}))

const REVIEWED = 'c0ffee1234567890c0ffee1234567890c0ffee12'
const MOVED = 'ba5eba11ba5eba11ba5eba11ba5eba11ba5eba11'

function stubGitHub(head: string, author = 'sample-author', draft = false): string[][] {
  const posts: string[][] = []
  vi.mocked(ghExecFileAsync).mockImplementation(async (args) => {
    if (args[1] === 'user') {
      return { stdout: 'sample-reviewer\n', stderr: '' }
    }
    if (args.includes('POST')) {
      posts.push(args)
      return { stdout: JSON.stringify({ id: 9001, commit_id: REVIEWED }), stderr: '' }
    }
    return { stdout: JSON.stringify({ headSha: head, author, state: 'open', draft }), stderr: '' }
  })
  return posts
}

const base = {
  repoPath: '/fixture/sample-repo',
  prNumber: 61,
  body: 'Looks right to me.',
  reviewedHeadSha: REVIEWED
}

beforeEach(() => {
  vi.mocked(ghExecFileAsync).mockReset()
})

it('pins the review to the reviewed SHA and always sends an explicit event', async () => {
  const posts = stubGitHub(REVIEWED)
  const result = await submitPRReview({ ...base, event: 'APPROVE' })
  expect(result).toEqual({ ok: true, reviewId: 9001, commitId: REVIEWED, login: 'sample-reviewer' })
  expect(posts).toHaveLength(1)
  expect(posts[0]).toContain(`commit_id=${REVIEWED}`)
  expect(posts[0]).toContain('event=APPROVE')
})

it('blocks without posting when the head moved since the diff was loaded', async () => {
  const posts = stubGitHub(MOVED)
  const result = await submitPRReview({ ...base, event: 'COMMENT' })
  expect(result).toMatchObject({ ok: false, blocker: 'head-moved', currentHeadSha: MOVED })
  expect(posts).toHaveLength(0)
})

it('refuses approving your own pull request without posting', async () => {
  const posts = stubGitHub(REVIEWED, 'Sample-Reviewer')
  const result = await submitPRReview({ ...base, event: 'APPROVE' })
  expect(result).toMatchObject({ ok: false, blocker: 'own-pull-request' })
  expect(posts).toHaveLength(0)
})

it('on a draft, refuses Approve without posting but still sends Request changes', async () => {
  const posts = stubGitHub(REVIEWED, 'sample-author', true)
  expect(await submitPRReview({ ...base, event: 'APPROVE' })).toMatchObject({
    ok: false,
    blocker: 'draft-approval'
  })
  expect(posts).toHaveLength(0)
  expect(await submitPRReview({ ...base, event: 'REQUEST_CHANGES' })).toMatchObject({ ok: true })
  expect(posts[0]).toContain('event=REQUEST_CHANGES')
})
