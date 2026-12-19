import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { GitHubWorkItemDetails } from '../../../../shared/github/work-items/work-item-types'
import { prPageSnapshotKey } from '../../../../shared/github/pull-requests/pr-page-snapshot'
import { PrPageSnapshotStore } from './pr-page-snapshot-store'

const DAY = 24 * 60 * 60 * 1000
let root: string
let now: number
const clock = () => now

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-pr-page-snapshot-test-'))
  now = Date.UTC(2026, 0, 15)
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

// Synthetic data only.
function details(
  number: number,
  extra: Partial<GitHubWorkItemDetails> = {}
): GitHubWorkItemDetails {
  return {
    item: {
      id: `https://github.com/acme/api/pull/${number}`,
      type: 'pr',
      number,
      title: `Change ${number}`,
      state: 'open',
      url: `https://github.com/acme/api/pull/${number}`,
      labels: [],
      updatedAt: '2026-01-15T00:00:00Z',
      author: 'octo'
    },
    body: 'Body',
    comments: [],
    headSha: 'abc123',
    ...extra
  }
}
const key = (number: number) =>
  prPageSnapshotKey({
    githubHost: 'github.com',
    execution: 'local',
    account: 'ambient',
    owner: 'acme',
    repo: 'api',
    number
  })

describe('PR page snapshot store', () => {
  it('survives a restart: a new store over the same folder reads what the last one wrote', async () => {
    await new PrPageSnapshotStore(root, {}, clock).set(key(1), {
      details: details(1),
      fetchedAt: now
    })
    const reopened = new PrPageSnapshotStore(root, {}, clock)
    expect(await reopened.get(key(1))).toEqual({ details: details(1), fetchedAt: now })
    expect(await reopened.get(key(2))).toBeNull()
  })

  it('keeps no signed image URLs on disk', async () => {
    const store = new PrPageSnapshotStore(root, {}, clock)
    const signed = 'https://private-user-images.githubusercontent.com/1/a.png?jwt=SIGNED'
    await store.set(key(1), {
      details: details(1, {
        bodyImageUrls: { 'a.png': signed },
        comments: [
          {
            id: 1,
            author: 'octo',
            authorAvatarUrl: '',
            body: 'see',
            createdAt: '2026-01-15T00:00:00Z',
            url: '',
            bodyImageUrls: { 'b.png': signed }
          }
        ]
      }),
      fetchedAt: now
    })
    const [file] = await readdir(root)
    expect(await readFile(join(root, file), 'utf8')).not.toContain('jwt=')
    const read = await store.get(key(1))
    expect(read?.details.bodyImageUrls).toBeUndefined()
    expect(read?.details.comments[0]?.bodyImageUrls).toBeUndefined()
  })

  it('ages out an entry read more than 14 days after it was fetched', async () => {
    const store = new PrPageSnapshotStore(root, {}, clock)
    await store.set(key(1), { details: details(1), fetchedAt: now })
    now += 15 * DAY
    expect(await store.get(key(1))).toBeNull()
    expect(await readdir(root)).toEqual([])
  })

  it('evicts the least recently used entries past the entry cap', async () => {
    const store = new PrPageSnapshotStore(root, { maxEntries: 2 }, clock)
    await store.set(key(1), { details: details(1), fetchedAt: now })
    now += 1000
    await store.set(key(2), { details: details(2), fetchedAt: now })
    now += 1000
    // Reading #1 makes #2 the least recently used.
    expect(await store.get(key(1))).not.toBeNull()
    now += 1000
    await store.set(key(3), { details: details(3), fetchedAt: now })
    expect(await store.get(key(2))).toBeNull()
    expect(await store.get(key(1))).not.toBeNull()
    expect(await store.get(key(3))).not.toBeNull()
  })

  it('skips an entry over the size cap and drops its older copy', async () => {
    const store = new PrPageSnapshotStore(root, { maxEntryBytes: 4096 }, clock)
    await store.set(key(1), { details: details(1), fetchedAt: now })
    await store.set(key(1), { details: details(1, { body: 'x'.repeat(8192) }), fetchedAt: now })
    expect(await store.get(key(1))).toBeNull()
  })

  it('keys by host, account and execution so one account never reads another account’s copy', async () => {
    const store = new PrPageSnapshotStore(root, {}, clock)
    await store.set(key(1), { details: details(1), fetchedAt: now })
    const bound = prPageSnapshotKey({
      githubHost: 'github.com',
      execution: 'local',
      account: 'github.com:octo',
      owner: 'acme',
      repo: 'api',
      number: 1
    })
    expect(await store.get(bound)).toBeNull()
    expect(key(1)).toBe(
      prPageSnapshotKey({
        githubHost: 'GitHub.com',
        execution: 'local',
        account: 'ambient',
        owner: 'Acme',
        repo: 'API',
        number: 1
      })
    )
  })
})
