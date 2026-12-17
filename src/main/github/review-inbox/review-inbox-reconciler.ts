// Keeps the review inbox in step with GitHub: a poll every 5 minutes while Orca is open, at once on start,
// wake and any hint, one at a time. Read-only toward GitHub; hints only move the next poll earlier.
import {
  parseReviewRequestKey,
  type ReviewCoverage,
  type ReviewCoverageReason,
  type ReviewInboxMark,
  type ReviewInboxSnapshot,
  type ReviewReconcileHint,
  type ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'
import { diffReviewRows, reviewKeysToConfirm } from './review-inbox-diff'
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

export class ReviewInboxReconciler {
  private readonly now: () => number
  private readonly timers: Timers
  private coverage: ReviewCoverage = { status: 'pending' }
  private lastGoodAt: number | null = null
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
      coverage: this.coverage,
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
      this.setCoverage(reasonOf(error), startedAt)
      return
    }
    for (const account of accounts) {
      try {
        reason = worse(reason, await this.pollAccount(account))
      } catch (error) {
        // The store didn't answer: nothing was written, so the last good list stands.
        console.warn('[review-inbox] poll failed:', error)
        reason = worse(reason, 'partial')
      }
    }
    await this.deps.store.prune(startedAt).catch(() => {})
    this.setCoverage(reason, startedAt)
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

  private setCoverage(reason: ReviewCoverageReason | null, at: number): void {
    const previous = this.coverage
    if (reason === null) {
      this.lastGoodAt = at
      this.coverage = { status: 'ok', lastPollAt: at }
    } else {
      // A missing read:org or one unreadable PR still leaves a good list; only a failed search is stale.
      if (reason === 'scope-missing-read-org' || reason === 'partial') {
        this.lastGoodAt = at
      }
      this.coverage = { status: 'degraded', lastPollAt: at, lastGoodAt: this.lastGoodAt, reason }
    }
    if (JSON.stringify(previous) !== JSON.stringify(this.coverage)) {
      this.changed()
    }
  }
}
