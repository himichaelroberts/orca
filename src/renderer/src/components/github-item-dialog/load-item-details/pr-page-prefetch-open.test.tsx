// @vitest-environment happy-dom

import { act, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitHubWorkItemDetails } from '../../../../../shared/github/work-items/work-item-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { PullRequestDeepLink } from '../../../../../shared/github/pull-request-deep-link'
import { useAppStore } from '@/store'
import { workItemDetailsCache } from './work-item-details-cache'
import { useGitHubWorkItemDetails } from './use-github-work-item-details'
import { resolvePullRequestDeepLink } from '@/lib/work-items/github/pull-request-deep-link-open'
import { resolvePullRequestPagePrefetch } from '@/lib/work-items/github/pr-page-cache/pr-page-prefetch'
import {
  resetPrPageSnapshotsForTest,
  savePrPageSnapshot
} from '@/lib/work-items/github/pr-page-cache/pr-page-snapshots'
import type * as FetchSettle from './work-item-details-fetch-settle'

const loadDetails = vi.hoisted(() => vi.fn<() => Promise<GitHubWorkItemDetails | null>>())
vi.mock('./work-item-details-fetch-settle', async (importOriginal) => ({
  ...(await importOriginal<typeof FetchSettle>()),
  loadOrdinaryWorkItemDetails: loadDetails
}))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function pendingBridge(): unknown {
  return new Proxy(() => {}, {
    get: (_target, key) =>
      typeof key === 'string' && /^on[A-Z]/.test(key) ? () => () => {} : pendingBridge(),
    apply: () => new Promise<never>(() => {})
  })
}

// Synthetic data only.
const repo: Repo = {
  id: 'acme-api',
  path: '/src/acme-api',
  displayName: 'api',
  badgeColor: '#000',
  addedAt: 0,
  kind: 'git',
  gitRemoteIdentity: {
    canonicalKey: 'github.com/acme/api',
    remoteName: 'origin',
    remoteUrl: 'https://github.com/acme/api.git'
  }
}
const link: PullRequestDeepLink = { owner: 'acme', repo: 'api', number: 7, tab: 'conversation' }

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>
let bodies: (string | undefined)[]

beforeEach(() => {
  bodies = []
  workItemDetailsCache.clear()
  resetPrPageSnapshotsForTest()
  loadDetails.mockReset()
  loadDetails.mockReturnValue(new Promise(() => {}))
  vi.stubGlobal('api', pendingBridge())
  useAppStore.setState({ repos: [repo] })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})

describe('prefetch-on-visible then open', () => {
  it('opens a prefetched PR from the prefetch with no read of its own', async () => {
    const prefetch = resolvePullRequestPagePrefetch(link)
    expect(prefetch).not.toBeNull()
    const target = resolvePullRequestDeepLink([repo], link)!
    const { repoId: _repoId, ...item } = target.workItem
    // What the chip's background read saved, under the key it computed.
    savePrPageSnapshot(prefetch!.key, { item, body: 'Prefetched body', comments: [] })

    function Harness(): null {
      const state = useGitHubWorkItemDetails({
        workItem: target.workItem,
        repoPath: target.repo.path,
        effectiveRepoId: target.repo.id,
        sourceContext: target.sourceContext
      })
      useLayoutEffect(() => {
        bodies.push(state.details?.body)
      })
      return null
    }
    await act(async () => root.render(<Harness />))
    expect(bodies.at(-1)).toBe('Prefetched body')
    expect(loadDetails).not.toHaveBeenCalled()
  })
})
