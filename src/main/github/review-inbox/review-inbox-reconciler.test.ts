import { describe, expect, it } from 'vitest'
import {
  reviewRequestKey,
  type ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'
import { inProcessReviewInbox } from './review-inbox-ops'
import { ReviewInboxReconciler } from './review-inbox-reconciler'
import {
  ReviewInboxSourceError,
  type AuthoredConfirmResult,
  type AuthoredPr,
  type ReviewConfirmResult,
  type ReviewInboxPr,
  type ReviewInboxSource,
  type ReviewInboxTeam
} from './review-inbox-source'
import { ReviewInboxStore } from './review-inbox-store'

const KEY = reviewRequestKey('acme', 'web', 7)
const MINE = reviewRequestKey('acme', 'web', 9)

const authoredPr = (patch: Partial<AuthoredPr> = {}): AuthoredPr => ({
  title: 'Add retries',
  url: 'https://github.com/acme/web/pull/9',
  state: 'OPEN',
  isDraft: false,
  updatedAt: 500,
  checks: 'passing',
  review: 'review-required',
  ...patch
})

function pr(patch: Partial<ReviewInboxPr> = {}): ReviewInboxPr {
  return {
    title: 'Fix retries',
    url: 'https://github.com/acme/web/pull/7',
    state: 'OPEN',
    isDraft: false,
    requestedUsers: ['me'],
    requestedTeams: [],
    latestReviews: [],
    timeline: [
      {
        kind: 'requested',
        at: 100,
        actor: { login: 'dana', isBot: false },
        reviewer: { kind: 'user', login: 'me' }
      }
    ],
    ...patch
  }
}

function harness() {
  const github: {
    hits: ReviewRequestKey[] | Error
    teams: ReviewInboxTeam[] | null
    confirm: Map<ReviewRequestKey, ReviewConfirmResult>
    authored: ReviewRequestKey[] | Error
    confirmAuthored: Map<ReviewRequestKey, AuthoredConfirmResult>
  } = {
    hits: [KEY],
    teams: [],
    confirm: new Map([[KEY, { kind: 'ok', pr: pr() }]]),
    authored: [],
    confirmAuthored: new Map()
  }
  const source: ReviewInboxSource = {
    accounts: async () => [{ user: 'me', scopes: ['repo', 'read:org'] }],
    search: async () => {
      if (github.hits instanceof Error) {
        throw github.hits
      }
      return github.hits
    },
    myTeams: async () => github.teams,
    confirm: async (_account, keys) =>
      new Map(keys.map((key) => [key, github.confirm.get(key) ?? { kind: 'error' }])),
    searchAuthored: async () => {
      if (github.authored instanceof Error) {
        throw github.authored
      }
      return github.authored
    },
    confirmAuthored: async (_account, keys) =>
      new Map(keys.map((key) => [key, github.confirmAuthored.get(key) ?? { kind: 'error' }]))
  }
  let now = 1_000
  const reconciler = new ReviewInboxReconciler({
    store: inProcessReviewInbox(ReviewInboxStore.open(':memory:')),
    source,
    host: 'local',
    now: () => now
  })
  return {
    github,
    reconciler,
    advance: (ms: number) => {
      now += ms
    },
    row: async () => (await reconciler.snapshot()).rows.find((row) => row.key === KEY)
  }
}

describe('ReviewInboxReconciler', () => {
  it('lists a new direct request with its requester (A1)', async () => {
    const h = harness()
    await h.reconciler.pollNow()
    expect(await h.row()).toMatchObject({
      account: 'me',
      orcaUrl: 'orca://pull/acme/web/7',
      resolvedAt: null,
      github: {
        requestedNow: true,
        requestedAs: [{ kind: 'user' }],
        requester: { login: 'dana' }
      }
    })
    expect((await h.reconciler.snapshot()).coverage.status).toBe('ok')
  })

  it('never resolves a row when the poll fails, and says coverage is degraded (A13, A14)', async () => {
    const h = harness()
    await h.reconciler.pollNow()
    h.github.hits = new ReviewInboxSourceError('network', 'offline')
    h.github.confirm = new Map()
    await h.reconciler.pollNow()
    expect((await h.row())?.resolvedAt).toBe(null)
    expect((await h.reconciler.snapshot()).coverage).toMatchObject({
      status: 'degraded',
      reason: 'network',
      lastGoodAt: 1_000
    })
  })

  it('resolves a removed request only from a successful confirm, keeping its marks (A9)', async () => {
    const h = harness()
    await h.reconciler.pollNow()
    await h.reconciler.mark({ account: 'me', key: KEY }, { kind: 'read' })
    h.github.hits = []
    h.github.confirm.set(KEY, { kind: 'ok', pr: pr({ requestedUsers: [] }) })
    h.advance(60_000)
    await h.reconciler.pollNow()
    expect(await h.row()).toMatchObject({
      resolvedAt: 61_000,
      github: { requestedNow: false, resolvedReason: 'removed' },
      attention: { readAt: 1_000 }
    })
  })

  it('keeps a PR it can no longer read, marked unverifiable (A15)', async () => {
    const h = harness()
    await h.reconciler.pollNow()
    h.github.hits = []
    h.github.confirm.set(KEY, { kind: 'denied' })
    await h.reconciler.pollNow()
    expect(await h.row()).toMatchObject({ resolvedAt: null, github: { unverifiable: true } })
  })

  it('lists a team request through the account’s team membership (A2)', async () => {
    const h = harness()
    h.github.teams = [{ org: 'acme', slug: 'platform' }]
    h.github.confirm.set(KEY, {
      kind: 'ok',
      pr: pr({ requestedUsers: [], requestedTeams: [{ org: 'Acme', slug: 'platform' }] })
    })
    await h.reconciler.pollNow()
    expect((await h.row())?.github.requestedAs).toEqual([
      { kind: 'team', org: 'Acme', slug: 'platform' }
    ])
  })

  it('ignores a stale search hit GitHub no longer requests', async () => {
    const h = harness()
    h.github.confirm.set(KEY, { kind: 'ok', pr: pr({ requestedUsers: [] }) })
    await h.reconciler.pollNow()
    expect(await h.row()).toBeUndefined()
  })

  // My PRs reads in the same pass but never becomes a review row, and keeps what it can't read or search.
  it('keeps authored PRs out of review rows, and keeps them through denied and failed reads', async () => {
    const h = harness()
    h.github.authored = [MINE]
    h.github.confirmAuthored.set(MINE, { kind: 'ok', pr: authoredPr() })
    await h.reconciler.pollNow()
    let snapshot = await h.reconciler.snapshot()
    expect(snapshot.rows.map((row) => row.key)).toEqual([KEY])
    expect(snapshot.authored).toMatchObject({
      rows: [{ key: MINE, account: 'me', checks: 'passing', review: 'review-required' }],
      coverage: { status: 'ok' }
    })

    h.github.authored = []
    h.github.confirmAuthored.set(MINE, { kind: 'denied' })
    await h.reconciler.pollNow()
    snapshot = await h.reconciler.snapshot()
    expect(snapshot.authored?.rows).toMatchObject([{ key: MINE, unverifiable: true }])
    expect(snapshot.authored?.coverage).toMatchObject({ status: 'degraded', reason: 'partial' })

    h.github.authored = new ReviewInboxSourceError('rate-limited', 'slow down')
    h.github.confirmAuthored.set(MINE, { kind: 'error' })
    await h.reconciler.pollNow()
    snapshot = await h.reconciler.snapshot()
    expect(snapshot.authored?.rows.map((row) => row.key)).toEqual([MINE])
    expect(snapshot.authored?.coverage).toMatchObject({ reason: 'rate-limited' })
    expect(snapshot.coverage.status).toBe('ok')

    h.github.authored = []
    h.github.confirmAuthored.set(MINE, { kind: 'ok', pr: authoredPr({ state: 'MERGED' }) })
    await h.reconciler.pollNow()
    expect((await h.reconciler.snapshot()).authored?.rows).toEqual([])
  })
})
