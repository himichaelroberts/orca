// The agent's own GitHub posts, recorded twice: an intent before the write and its receipt after, so
// the webhook for the post is never taken for its owner's words (both post as the owner's account).
import type SyncDatabase from '../../sqlite/sync-database'
import type {
  PrFeedbackLoop,
  PrIntent,
  PrIntentState,
  PrPostKind
} from './pr-feedback-intent-types'

export type { PrFeedbackLoop, PrIntent, PrIntentState, PrPostKind }

export const PR_FEEDBACK_INTENTS_SQL = `
  CREATE TABLE IF NOT EXISTS pr_feedback_intents (
    intent_id TEXT PRIMARY KEY,
    bot_id TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    subject TEXT NOT NULL COLLATE NOCASE,
    kind TEXT NOT NULL,
    in_reply_to TEXT,
    body_sha TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    state TEXT NOT NULL,
    github_id TEXT,
    review_id TEXT,
    settled_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_pr_feedback_intents_subject
    ON pr_feedback_intents(subject, created_at);
  CREATE INDEX IF NOT EXISTS idx_pr_feedback_intents_github
    ON pr_feedback_intents(github_id) WHERE github_id IS NOT NULL;
  CREATE INDEX IF NOT EXISTS idx_pr_feedback_intents_review
    ON pr_feedback_intents(review_id) WHERE review_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS pr_feedback_loops (
    bot_id TEXT NOT NULL,
    subject TEXT NOT NULL COLLATE NOCASE,
    loops INTEGER NOT NULL,
    last_owner_wake_at INTEGER,
    last_self_at INTEGER,
    paused_until INTEGER,
    PRIMARY KEY (bot_id, subject)
  );
`

const KINDS: readonly PrPostKind[] = ['comment', 'reply', 'review']
const STATES: readonly PrIntentState[] = ['pending', 'published', 'failed', 'abandoned']
const nullableText = (value: unknown) =>
  value === null || value === undefined ? null : String(value)

function intentOf(row: Record<string, unknown>): PrIntent | null {
  const kind = KINDS.find((entry) => entry === row.kind)
  const state = STATES.find((entry) => entry === row.state)
  if (!kind || !state) {
    return null
  }
  return {
    intentId: String(row.intent_id),
    botId: String(row.bot_id),
    chatId: String(row.chat_id),
    subject: String(row.subject),
    kind,
    inReplyTo: nullableText(row.in_reply_to),
    bodySha: String(row.body_sha),
    createdAt: Number(row.created_at),
    state,
    githubId: nullableText(row.github_id),
    reviewId: nullableText(row.review_id)
  }
}

export class PrFeedbackIntents {
  constructor(
    private readonly db: SyncDatabase,
    private readonly readOnly: boolean,
    private readonly transaction: <T>(write: () => T) => T
  ) {}

  static ensure(db: SyncDatabase): void {
    db.exec(PR_FEEDBACK_INTENTS_SQL)
  }

  private assertWritable(): void {
    if (this.readOnly) {
      throw new Error('A newer Orca owns this items file; it can record no GitHub post.')
    }
  }

  /** Committed before the GitHub write starts. */
  begin(intent: Omit<PrIntent, 'state' | 'githubId' | 'reviewId'>): void {
    this.assertWritable()
    this.transaction(() =>
      this.db
        .prepare(
          `INSERT INTO pr_feedback_intents
            (intent_id, bot_id, chat_id, subject, kind, in_reply_to, body_sha, created_at, state)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(
          intent.intentId,
          intent.botId,
          intent.chatId,
          intent.subject,
          intent.kind,
          intent.inReplyTo,
          intent.bodySha,
          intent.createdAt
        )
    )
  }

  /** The receipt, or how it ended without one; an intent leaves pending once. */
  settle(
    intentId: string,
    outcome:
      | { state: 'published'; githubId: string; reviewId: string | null }
      | { state: 'failed' | 'abandoned' },
    at: number
  ): PrIntent | null {
    if (this.readOnly) {
      return null
    }
    return this.transaction(() => {
      this.db
        .prepare(
          `UPDATE pr_feedback_intents SET state = ?, github_id = ?, review_id = ?, settled_at = ?
           WHERE intent_id = ? AND state = 'pending'`
        )
        .run(
          outcome.state,
          outcome.state === 'published' ? outcome.githubId : null,
          outcome.state === 'published' ? outcome.reviewId : null,
          at,
          intentId
        )
      return this.get(intentId)
    })
  }

  get(intentId: string): PrIntent | null {
    const row = this.db
      .prepare('SELECT * FROM pr_feedback_intents WHERE intent_id = ?')
      .get(intentId)
    return row ? intentOf(row) : null
  }

  /** A published post whose comment or review id is this object's. */
  receiptFor(objectId: string): PrIntent | null {
    if (this.readOnly) {
      return null
    }
    const row = this.db
      .prepare(
        `SELECT * FROM pr_feedback_intents WHERE state = 'published'
         AND (github_id = ? OR review_id = ?) LIMIT 1`
      )
      .get(objectId, objectId)
    return row ? intentOf(row) : null
  }

  /** Intents on this PR, newest first, made at or after `since`. */
  onSubject(subject: string, since: number): PrIntent[] {
    if (this.readOnly) {
      return []
    }
    return this.db
      .prepare(
        `SELECT * FROM pr_feedback_intents WHERE subject = ? AND created_at >= ?
         ORDER BY created_at DESC`
      )
      .all(subject, since)
      .map(intentOf)
      .filter((intent): intent is PrIntent => intent !== null)
  }

  /** Intents still pending from before `before`: a crash between the write and its receipt. */
  pendingBefore(before: number): PrIntent[] {
    if (this.readOnly) {
      return []
    }
    return this.db
      .prepare(`SELECT * FROM pr_feedback_intents WHERE state = 'pending' AND created_at < ?`)
      .all(before)
      .map(intentOf)
      .filter((intent): intent is PrIntent => intent !== null)
  }

  loop(botId: string, subject: string): PrFeedbackLoop {
    const row = this.readOnly
      ? undefined
      : this.db
          .prepare('SELECT * FROM pr_feedback_loops WHERE bot_id = ? AND subject = ?')
          .get(botId, subject)
    const time = (value: unknown) => (value === null || value === undefined ? null : Number(value))
    return row
      ? {
          loops: Number(row.loops),
          lastOwnerWakeAt: time(row.last_owner_wake_at),
          lastSelfAt: time(row.last_self_at),
          pausedUntil: time(row.paused_until)
        }
      : { loops: 0, lastOwnerWakeAt: null, lastSelfAt: null, pausedUntil: null }
  }

  saveLoop(botId: string, subject: string, loop: PrFeedbackLoop): void {
    if (this.readOnly) {
      return
    }
    this.transaction(() =>
      this.db
        .prepare(
          `INSERT INTO pr_feedback_loops
            (bot_id, subject, loops, last_owner_wake_at, last_self_at, paused_until)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(bot_id, subject) DO UPDATE SET loops = excluded.loops,
             last_owner_wake_at = excluded.last_owner_wake_at,
             last_self_at = excluded.last_self_at, paused_until = excluded.paused_until`
        )
        .run(botId, subject, loop.loops, loop.lastOwnerWakeAt, loop.lastSelfAt, loop.pausedUntil)
    )
  }
}
