import { afterEach, describe, expect, it, vi } from 'vitest'

const serverSlugRead = vi.hoisted(() => vi.fn())
vi.mock('@/runtime/repository-github/github-slug-owner-api', () => ({
  gitHubSlugApiForTarget: () => ({ projectWorkItemDetailsBySlug: serverSlugRead })
}))

import { readPullRequestDetailsBySlug } from './github-pull-request-slug-details'

const fork = { host: 'github.com', owner: 'himichaelroberts', repo: 'orca' }
const details = (url: string) => ({
  ok: true,
  details: { item: { type: 'pr', number: 6, url }, body: '', comments: [] }
})

describe('readPullRequestDetailsBySlug', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    serverSlugRead.mockReset()
  })

  it("reads on the chat's server first, then this computer, and accepts only the addressed PR", async () => {
    const localSlugRead = vi.fn(async () =>
      details('https://github.com/himichaelroberts/orca/pull/6')
    )
    vi.stubGlobal('window', { api: { gh: { projectWorkItemDetailsBySlug: localSlugRead } } })
    // An older server answers with upstream's PR of the same number.
    serverSlugRead.mockResolvedValue(details('https://github.com/stablyai/orca/pull/6'))
    const read = await readPullRequestDetailsBySlug(
      { kind: 'environment', environmentId: 'env-1' },
      fork,
      6
    )
    expect(serverSlugRead).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'himichaelroberts', repo: 'orca', number: 6, type: 'pr' })
    )
    expect(read?.item.url).toBe('https://github.com/himichaelroberts/orca/pull/6')
    expect(read?.filesUnavailable).toBe(true)
  })

  it('gives up with null when no host can read it', async () => {
    vi.stubGlobal('window', {
      api: {
        gh: {
          projectWorkItemDetailsBySlug: vi.fn(async () => {
            throw new Error('no gh')
          })
        }
      }
    })
    expect(await readPullRequestDetailsBySlug({ kind: 'local' }, fork, 6)).toBeNull()
  })
})
