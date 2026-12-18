// Keeps the review inbox in step with GitHub: a poll every 5 minutes while Orca is open, at once on start,
// wake and any hint, one at a time. Read-only toward GitHub; hints only move the next poll earlier.
// The same pass reads the accounts' own open PRs for Activity › My PRs, kept in memory.
import {
  parseReviewRequestKey,
  type AuthoredPrRow,
  type ReviewCoverage,
  type ReviewCoverageReason,
  type ReviewInboxMark,
  type ReviewInboxSnapshot,
  type ReviewReconcileHint,
  type ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'
import { diffReviewRows, reviewKeysToConfirm } from './review-inbox-diff'
import { authoredKeysToConfirm, foldAuthoredPrs } from './review-inbox-authored'
import {
  ReviewInboxSourceError,
  type ReviewInboxAccount,
  type ReviewInboxSource
} from './review-inbox-source'
import type { ReviewInboxRemote } from './review-inbox-ops'

export const REVIEW_POLL_INTERVAL_MS = 5 * 60 * 1000
// Hints arrive in bursts (several bots, several events): one poll covers them.
const HINT_DEBOUNCE_MS = 2_000
// Search may not list a request for a little while after GitHub records it.
const HINT_FOLLOW_UP_MS = 60_000

type TimerHandle = ReturnType<typeof setTimeout>

type Timers = {
  setTimeout: (callback: () => void, ms: number) => TimerHandle
  clearTimeout: (handle: TimerHandle | null) => void
}

export type ReviewInboxReconcilerDeps = {
  store: ReviewInboxRemote
  source: ReviewInboxSource
  host: string
  now?: () => number
  timers?: Timers
  onChange?: () => void
}

const REASON_RANK: Record<ReviewCoverageReason, number> = {
  'gh-auth-missing': 6,
  'rate-limited': 5,
  network: 4,
  'search-error': 3,
  'scope-missing-read-org': 2,
  partial: 1
}

function worse(
  a: ReviewCoverageReason | null,
  b: ReviewCoverageReason | null
): ReviewCoverageReason | null {
  if (a === null || b === null) {
    return a ?? b
  }
  return REASON_RANK[a] >= REASON_RANK[b] ? a : b
}

function reasonOf(error: unknown): ReviewCoverageReason {
  return error instanceof ReviewInboxSourceError ? error.reason : 'search-error'
}

type CoverageState = { coverage: ReviewCoverage; lastGoodAt: number | null }

function nextCoverage(
  previous: CoverageState,
  reason: ReviewCoverageReason | null,
  at: number
): CoverageState {
  if (reason === null) {
    return { coverage: { status: 'ok', lastPollAt: at }, lastGoodAt: at }
  }
  // A missing read:org or one unreadable PR still leaves a good list; only a failed search is stale.
  const lastGoodAt =
    reason === 'scope-missing-read-org' || reason === 'partial' ? at : previous.lastGoodAt
  return {
    coverage: { status: 'degraded', lastPollAt: at, lastGoodAt, reason },
    lastGoodAt
  }
}

export class ReviewInboxReconciler {
  private readonly now: () => number
  private readonly timers: Timers
  private reviews: CoverageState = { coverage: { status: 'pending' }, lastGoodAt: null }
  private authored: CoverageState = { coverage: { status: 'pending' }, lastGoodAt: null }
  private authoredRows = new Map<string, AuthoredPrRow[]>()
  private revision = 0
  private running: Promise<void> | null = null
  private rerun = false
  private timer: TimerHandle | null = null
  private followUp: TimerHandle | null = null
  private stopped = true

  constructor(private readonly deps: ReviewInboxReconcilerDeps) {
    this.now = deps.now ?? Date.now
    this.timers = deps.timers ?? {
      setTimeout: (callback, ms) => {
        const handle = setTimeout(callback, ms)
        handle.unref?.()
        return handle
      },
      clearTimeout: (handle) => {
        if (handle !== null) {
          clearTimeout(handle)
        }
      }
    }
  }

  start(firstPollDelayMs = 0): void {
    this.stopped = false
    this.schedule(firstPollDelayMs)
  }

  stop(): void {
    this.stopped = true
    this.timers.clearTimeout(this.timer)
    this.timers.clearTimeout(this.followUp)
    this.timer = null
    this.followUp = null
  }

  /** A hint from a trigger, a wake or the user: poll soon. Never creates or removes a row itself. */
  reconcile(hint: ReviewReconcileHint): void {
    if (this.stopped) {
      return
    }
    if (hint.key !== undefined && !parseReviewRequestKey(hint.key)) {
      return
    }
    this.schedule(hint.reason === 'trigger' ? HINT_DEBOUNCE_MS : 0)
    if (hint.reason === 'trigger') {
      this.timers.clearTimeout(this.followUp)
      this.followUp = this.timers.setTimeout(() => {
        this.followUp = null
        this.schedule(0)
      }, HINT_FOLLOW_UP_MS)
    }
  }

  async snapshot(): Promise<ReviewInboxSnapshot> {
    return {
      rows: await this.deps.store.listed(this.now()),
      coverage: this.reviews.coverage,
      authored: {
        rows: [...this.authoredRows.values()].flat(),
        coverage: this.authored.coverage
      },
      revision: this.revision
    }
  }

  async mark(
    target: { account: string; key: ReviewRequestKey },
    mark: ReviewInboxMark
  ): Promise<boolean> {
    const changed = await this.deps.store.mark(
      { ...target, host: this.deps.host },
      mark,
      this.now()
    )
    if (changed) {
      this.changed()
    }
    return changed
  }

  /** One full pass now, or right after the one running; resolves when it is done. */
  async pollNow(): Promise<void> {
    if (this.running) {
      this.rerun = true
      return this.running
    }
    this.running = (async () => {
      try {
        do {
          this.rerun = false
          await this.pollOnce()
        } while (this.rerun)
      } finally {
        this.running = null
      }
    })()
    return this.running
  }

  private schedule(delayMs: number): void {
    if (this.stopped) {
      return
    }
    this.timers.clearTimeout(this.timer)
    this.timer = this.timers.setTimeout(() => {
      this.timer = null
      void this.pollNow().finally(() => {
        if (this.timer === null) {
          this.schedule(REVIEW_POLL_INTERVAL_MS)
        }
      })
    }, delayMs)
  }

  private changed(): void {
    this.revision += 1
    this.deps.onChange?.()
  }

  private async pollOnce(): Promise<void> {
    const startedAt = this.now()
    let reason: ReviewCoverageReason | null = null
    let accounts: ReviewInboxAccount[]
    try {
      accounts = await this.deps.source.accounts()
    } catch (error) {
      this.setCoverage(reasonOf(error), reasonOf(error), startedAt)
      return
    }
    let authoredReason: ReviewCoverageReason | null = null
    for (const account of accounts) {
      try {
        reason = worse(reason, await this.pollAccount(account))
      } catch (error) {
        // The store didn't answer: nothing was written, so the last good list stands.
        console.warn('[review-inbox] poll failed:', error)
        reason = worse(reason, 'partial')
      }
      authoredReason = worse(authoredReason, await this.pollAuthored(account))
    }
    this.dropAuthoredOutside(accounts)
    await this.deps.store.prune(startedAt).catch(() => {})
    this.setCoverage(reason, authoredReason, startedAt)
  }

  private async pollAuthored(account: ReviewInboxAccount): Promise<ReviewCoverageReason | null> {
    const { source } = this.deps
    const previous = this.authoredRows.get(account.user) ?? []
    let reason: ReviewCoverageReason | null = null
    let hits: Set<ReviewRequestKey> | null = null
    try {
      hits = new Set(await source.searchAuthored(account))
    } catch (error) {
      reason = reasonOf(error)
    }
    const keys = authoredKeysToConfirm(previous, hits)
    let confirmed: Awaited<ReturnType<typeof source.confirmAuthored>> = new Map()
    try {
      confirmed = keys.length > 0 ? await source.confirmAuthored(account, keys) : new Map()
    } catch {
      reason = worse(reason, 'partial')
    }
    const { rows, partial } = foldAuthoredPrs(previous, {
      account: account.user,
      now: this.now(),
      confirmed
    })
    this.authoredRows.set(account.user, rows)
    // checkedAt moves on every poll; only what a card shows bumps the revision.
    const shown = (list: readonly AuthoredPrRow[]): string =>
      JSON.stringify(list.map(({ checkedAt: _checkedAt, ...rest }) => rest))
    if (shown(rows) !== shown(previous)) {
      this.changed()
    }
    return partial ? worse(reason, 'partial') : reason
  }

  /** An account gh is no longer logged in to lists nothing. */
  private dropAuthoredOutside(accounts: readonly ReviewInboxAccount[]): void {
    const users = new Set(accounts.map((account) => account.user))
    for (const user of this.authoredRows.keys()) {
      if (!users.has(user)) {
        this.authoredRows.delete(user)
        this.changed()
      }
    }
  }

  private async pollAccount(account: ReviewInboxAccount): Promise<ReviewCoverageReason | null> {
    const { store, source, host } = this.deps
    let reason: ReviewCoverageReason | null =
      account.scopes && !account.scopes.includes('read:org') ? 'scope-missing-read-org' : null
    let hits: Set<ReviewRequestKey> | null = null
    try {
      hits = new Set(await source.search(account))
    } catch (error) {
      reason = worse(reason, reasonOf(error))
    }
    const teams = await source.myTeams(account)
    const rows = await store.rowsOf(account.user, host)
    const keys = reviewKeysToConfirm(rows, hits)
    const confirmed = keys.length > 0 ? await source.confirm(account, keys) : new Map()
    const { upserts, partial } = diffReviewRows(rows, {
      account: account.user,
      host,
      now: this.now(),
      hits,
      myTeams: teams
        ? new Set(teams.map((team) => `${team.org}/${team.slug}`.toLowerCase()))
        : null,
      confirmed
    })
    await store.upsert(upserts)
    if (upserts.length > 0) {
      this.changed()
    }
    return partial ? worse(reason, 'partial') : reason
  }

  private setCoverage(
    reviews: ReviewCoverageReason | null,
    authored: ReviewCoverageReason | null,
    at: number
  ): void {
    const previous = JSON.stringify([this.reviews.coverage, this.authored.coverage])
    this.reviews = nextCoverage(this.reviews, reviews, at)
    // read:org only reaches team review requests; it never degrades the authored list.
    this.authored = nextCoverage(
      this.authored,
      authored === 'scope-missing-read-org' ? null : authored,
      at
    )
    if (JSON.stringify([this.reviews.coverage, this.authored.coverage]) !== previous) {
      this.changed()
    }
  }
}
