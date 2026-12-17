import { defineFixture } from '../../../component-fixtures/component-fixture'
import { PRReviewersPanel } from './panel'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'

// Synthetic data only: invented repo, people, team and commits.
const HEAD = 'c0ffee1234567890c0ffee1234567890c0ffee12'
const OLDER = 'ba5eba11ba5eba11ba5eba11ba5eba11ba5eba11'

const baseItem: GitHubWorkItem = {
  id: 'fixture-pr-61',
  type: 'pr',
  number: 61,
  title: 'Tighten the cache eviction policy',
  state: 'open',
  url: 'https://github.com/sample-org/sample-repo/pull/61',
  labels: [],
  updatedAt: '2026-01-05T09:00:00Z',
  author: 'sample-author',
  headSha: HEAD,
  reviewDecision: 'REVIEW_REQUIRED',
  reviewRequests: [
    {
      kind: 'team',
      org: 'sample-org',
      slug: 'platform',
      login: 'sample-org/platform',
      name: 'Platform',
      avatarUrl: ''
    }
  ],
  latestReviews: [],
  reviewHistory: [
    {
      login: 'sample-reviewer',
      state: 'COMMENTED',
      avatarUrl: 'data:,',
      submittedAt: '2026-01-04T10:00:00Z',
      commitOid: OLDER
    },
    {
      login: 'sample-author',
      state: 'COMMENTED',
      avatarUrl: 'data:,',
      submittedAt: '2026-01-03T10:00:00Z',
      commitOid: OLDER
    }
  ],
  repoId: 'fixture-repo'
}

type RequestResult = { ok: true } | { ok: false; error: string; errorCode?: string }

function stubRequest(result: Promise<RequestResult>): void {
  window.api.gh.requestPRReviewers = () => result
}

function stubRemove(): void {
  window.api.gh.removePRReviewers = () => Promise.resolve({ ok: true })
}

function Panel({
  item = baseItem,
  repoPath = '/fixture/sample-repo'
}: {
  item?: GitHubWorkItem
  repoPath?: string | null
}) {
  return (
    <div className="bg-background p-4">
      <PRReviewersPanel
        item={item}
        loading={false}
        repoPath={repoPath}
        onReviewersRequested={() => {}}
        onMutated={() => {}}
      />
    </div>
  )
}

async function clickReRequest(frame: HTMLElement): Promise<void> {
  const button = frame.querySelector<HTMLButtonElement>(
    'button[aria-label="Re-request review from sample-reviewer"]'
  )
  button?.click()
  await new Promise((resolve) => setTimeout(resolve, 50))
}

async function clickButton(frame: HTMLElement, label: string): Promise<void> {
  frame.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click()
  await new Promise((resolve) => setTimeout(resolve, 50))
}

/** A COMMENTED review on an older commit, no open request for that reviewer, and a pending team. */
export const idle = defineFixture({
  width: 332,
  render: () => <Panel />
})

export const inFlight = defineFixture({
  width: 332,
  setup: () => stubRequest(new Promise(() => {})),
  render: () => <Panel />,
  interact: clickReRequest
})

export const succeeded = defineFixture({
  width: 332,
  setup: () => stubRequest(Promise.resolve({ ok: true })),
  render: () => <Panel />,
  interact: clickReRequest
})

export const failed = defineFixture({
  width: 332,
  setup: () =>
    stubRequest(
      Promise.resolve({
        ok: false,
        error: 'Network error — check your connection.',
        errorCode: 'networkError'
      })
    ),
  render: () => <Panel />,
  interact: clickReRequest
})

export const permissionRefused = defineFixture({
  width: 332,
  setup: () =>
    stubRequest(
      Promise.resolve({
        ok: false,
        error:
          "You don't have permission to edit this pull request. Check your GitHub token scopes.",
        errorCode: 'github.pullRequestPermissionDenied'
      })
    ),
  render: () => <Panel />,
  interact: clickReRequest
})

/** Re-requested in GitHub: the reviewer is pending again and the older review stays in history. */
export const reRequestedElsewhere = defineFixture({
  width: 332,
  render: () => (
    <Panel
      item={{
        ...baseItem,
        reviewRequests: [
          ...(baseItem.reviewRequests ?? []),
          { login: 'sample-reviewer', name: null, avatarUrl: 'data:,' },
          { login: 'sample-second', name: null, avatarUrl: 'data:,' }
        ]
      }}
    />
  )
})

export const closedPullRequest = defineFixture({
  width: 332,
  render: () => <Panel item={{ ...baseItem, state: 'closed' }} />
})

export const noRepoContext = defineFixture({
  width: 332,
  render: () => <Panel repoPath={null} />
})

/** A removed team stays listed with Request, so it can be asked again here. */
export const removedTeam = defineFixture({
  width: 332,
  setup: stubRemove,
  render: () => <Panel />,
  interact: (frame) => clickButton(frame, 'Remove reviewer sample-org/platform')
})

export const requestingRemovedTeam = defineFixture({
  width: 332,
  setup: () => {
    stubRemove()
    stubRequest(new Promise(() => {}))
  },
  render: () => <Panel />,
  interact: async (frame) => {
    await clickButton(frame, 'Remove reviewer sample-org/platform')
    await clickButton(frame, 'Request review from sample-org/platform')
  }
})
