// The desktop host's one review inbox: it polls with this computer's gh logins and keeps its rows in the
// profile folder. Rows are never bot items and never go to Orca Cloud.
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import { onSystemResume } from '../../power/system-power-lifecycle'
import { LOCAL_EXECUTION_HOST_ID } from '../../../shared/execution-host/execution-host'
import type {
  ReviewInboxSnapshot,
  ReviewReconcileHint
} from '../../../shared/github/review-inbox/review-inbox-types'
import { ReviewInboxReconciler } from './review-inbox-reconciler'
import type { ReviewInboxSource } from './review-inbox-source'
import { BotsDbWorkerClient } from '../../bots/db-worker/bots-db-worker-client'
import { reviewInboxStoreFile } from './review-inbox-ops'

// The first read can come as the window opens, while startup is busy; the first look at GitHub can wait.
const FIRST_POLL_DELAY_MS = 5_000

let allowed = false
let reconciler: ReviewInboxReconciler | null = null
let db: BotsDbWorkerClient | null = null
let stopResume: (() => void) | null = null

function isE2E(): boolean {
  return process.env.ORCA_E2E_HEADLESS === '1' || process.env.ORCA_E2E_HEADFUL === '1'
}

async function sourceForThisRun(): Promise<{ source: ReviewInboxSource; delay: number } | null> {
  if (!isE2E()) {
    const { ghReviewInboxSource } = await import('./review-inbox-gh-source')
    return { source: ghReviewInboxSource, delay: FIRST_POLL_DELAY_MS }
  }
  // An E2E run never reads GitHub: only a journey's own fixture file.
  const fixture = process.env.ORCA_E2E_REVIEW_INBOX_FIXTURE
  if (!fixture) {
    return null
  }
  const { createReviewInboxFixtureSource } = await import('./review-inbox-fixture-source')
  return { source: createReviewInboxFixtureSource(fixture), delay: 0 }
}

/** After the first window, in the desktop app only: reads may start the inbox from then on. */
export function allowReviewInbox(): void {
  allowed = true
}

/** Started by the first read, so only a computer whose Activity rail shows reviews ever polls GitHub. */
export async function ensureReviewInbox(): Promise<ReviewInboxReconciler | null> {
  if (allowed && !reconciler) {
    await startReviewInbox()
  }
  return reconciler
}

async function startReviewInbox(): Promise<void> {
  if (reconciler) {
    return
  }
  const chosen = await sourceForThisRun()
  if (!chosen || reconciler) {
    return
  }
  // Its own client of the bots DB worker entry: the store's SQL runs off Electron main.
  db = new BotsDbWorkerClient()
  reconciler = new ReviewInboxReconciler({
    store: db.reviews(reviewInboxStoreFile(getProfileUserDataPath())),
    source: chosen.source,
    host: LOCAL_EXECUTION_HOST_ID
  })
  // Offline catch-up: nothing depends on a delivery having arrived while the computer slept.
  stopResume = onSystemResume(() => reconciler?.reconcile({ reason: 'wake' }))
  reconciler.start(chosen.delay)
}

export function stopReviewInbox(): void {
  allowed = false
  stopResume?.()
  stopResume = null
  reconciler?.stop()
  reconciler = null
  db?.dispose()
  db = null
}

/** A trigger delivery, a wake or a click: poll soon. Never throws. */
export function hintReviewInbox(hint: ReviewReconcileHint): void {
  try {
    reconciler?.reconcile(hint)
  } catch {
    // A hint is an optimisation; the timer is the floor.
  }
}

export const EMPTY_REVIEW_INBOX: ReviewInboxSnapshot = {
  rows: [],
  coverage: { status: 'pending' },
  revision: 0
}
