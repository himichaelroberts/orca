// This computer's GitHub review requests, as its host's reconciler keeps them. Read while something
// listens (the rail dot, the inbox); marks change only Orca's attention, never GitHub.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type {
  ReviewInboxMark,
  ReviewInboxSnapshot,
  ReviewRequestRow
} from '../../../../shared/github/review-inbox/review-inbox-types'

const LOCAL = { kind: 'local' } as const
// The host polls GitHub every 5 minutes; reading its rows is a local call.
const READ_INTERVAL_MS = 30_000
// The first read starts the host's inbox; read again soon rather than show "Checking GitHub" for a full interval.
const PENDING_REREAD_MS = 3_000
const PENDING_REREADS = 5

export const EMPTY_REVIEW_INBOX: ReviewInboxSnapshot = {
  rows: [],
  coverage: { status: 'pending' },
  revision: 0
}

let snapshot: ReviewInboxSnapshot = EMPTY_REVIEW_INBOX
const listeners = new Set<() => void>()
let stopReading: (() => void) | null = null
let refreshing = false
let pendingRereads = 0
const refreshingListeners = new Set<() => void>()

function publish(next: ReviewInboxSnapshot): void {
  snapshot = next
  listeners.forEach((listener) => listener())
}

async function read(method: string, params: unknown = {}): Promise<void> {
  try {
    publish(await callRuntimeRpc<ReviewInboxSnapshot>(LOCAL, method, params))
  } catch {
    // An older host, or none: keep what was last read.
  }
  if (snapshot.coverage.status === 'pending' && listeners.size > 0 && pendingRereads > 0) {
    pendingRereads -= 1
    window.setTimeout(() => void read('github.reviewInbox.list'), PENDING_REREAD_MS)
  }
}

export function subscribeReviewInbox(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    pendingRereads = PENDING_REREADS
    void read('github.reviewInbox.list')
    // Paused while hidden and slowed while unfocused; it reads again when the window comes back.
    stopReading = installWindowVisibilityInterval({
      run: () => void read('github.reviewInbox.list'),
      intervalMs: READ_INTERVAL_MS,
      slowWhileUnfocused: true
    })
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopReading?.()
      stopReading = null
    }
  }
}

export function readReviewInboxSnapshot(): ReviewInboxSnapshot {
  return snapshot
}

export function subscribeReviewInboxRefreshing(listener: () => void): () => void {
  refreshingListeners.add(listener)
  return () => refreshingListeners.delete(listener)
}

export function readReviewInboxRefreshing(): boolean {
  return refreshing
}

/** Asks the host to check GitHub now; resolves once it has. */
export async function refreshReviewInbox(): Promise<void> {
  if (refreshing) {
    return
  }
  refreshing = true
  refreshingListeners.forEach((listener) => listener())
  try {
    await read('github.reviewInbox.refresh')
  } finally {
    refreshing = false
    refreshingListeners.forEach((listener) => listener())
  }
}

/** Shown at once, then confirmed by the host's answer. */
export function markReviewRequest(row: ReviewRequestRow, mark: ReviewInboxMark): void {
  const now = Date.now()
  publish({
    ...snapshot,
    rows: snapshot.rows.map((entry) =>
      entry.key === row.key && entry.account === row.account
        ? { ...entry, attention: markedAttention(entry.attention, mark, now) }
        : entry
    )
  })
  void read('github.reviewInbox.mark', { account: row.account, key: row.key, mark })
}

function markedAttention(
  attention: ReviewRequestRow['attention'],
  mark: ReviewInboxMark,
  now: number
): ReviewRequestRow['attention'] {
  switch (mark.kind) {
    case 'read':
      return { ...attention, readAt: now }
    case 'unread':
      return { ...attention, readAt: null }
    case 'snooze':
      return { readAt: now, snoozedUntil: mark.until }
    case 'unsnooze':
      return { ...attention, snoozedUntil: null }
  }
}
