// PR routes' durable state in bot-items.sqlite: each GitHub object a bot was woken on (or kept quiet
// for), and how far each route has read. Created on every open, never a numbered step, so a file
// this build touched stays writable by an Orca without it.
import type SyncDatabase from '../../sqlite/sync-database'
import {
  PR_FEEDBACK_EVENTS,
  type PrFeedbackKind
} from '../../../shared/pr-feedback/pr-feedback-facts'

export const PR_FEEDBACK_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS pr_feedback_objects (
    bot_id TEXT NOT NULL,
    subject TEXT NOT NULL COLLATE NOCASE,
    kind TEXT NOT NULL,
    object_id TEXT NOT NULL,
    review_id TEXT,
    event_commit TEXT,
    outcome TEXT NOT NULL,
    automation_id TEXT,
    admitted_at INTEGER NOT NULL,
    PRIMARY KEY (bot_id, subject, kind, object_id)
  );
  CREATE TABLE IF NOT EXISTS pr_feedback_routes (
    bot_id TEXT NOT NULL,
    subject TEXT NOT NULL COLLATE NOCASE,
    read_until INTEGER NOT NULL,
    PRIMARY KEY (bot_id, subject)
  );
`

/** What became of an object: woke the bot (or folded into its wake), or was kept from it. */
export const PR_FEEDBACK_OUTCOMES = ['admitted', 'self', 'held', 'noise', 'paused'] as const
export type PrFeedbackOutcome = (typeof PR_FEEDBACK_OUTCOMES)[number]

function isOutcome(value: unknown): value is PrFeedbackOutcome {
  return PR_FEEDBACK_OUTCOMES.some((outcome) => outcome === value)
}

export type PrFeedbackObjectInput = {
  botId: string
  subject: string
  kind: PrFeedbackKind
  objectId: string
  reviewId?: string | null
  eventCommit?: string | null
  outcome: PrFeedbackOutcome
  automationId?: string | null
  at: number
}

/** An open item that links a pull request, with the chat that owns it. */
export type PrRouteLinkRow = {
  botId: string
  chatId: string
  itemUid: string
  subject: string
  lastActivityAt: number
}

const ROUTE_LINKS_SQL = `SELECT i.owner_bot_id AS bot_id, i.chat_id, i.uid, l.ref, i.last_activity_at
  FROM active_item_links l JOIN items i ON i.uid = l.item_uid
  WHERE l.kind = 'pr' AND i.assignee_kind IS NULL AND i.status NOT IN ('done', 'canceled')
  ORDER BY i.last_activity_at DESC, i.last_event_id DESC`

export class PrFeedbackTables {
  /** readOnly: a newer Orca's file, which this build may read but never write. */
  constructor(
    private readonly db: SyncDatabase,
    private readonly readOnly: boolean,
    private readonly transaction: <T>(write: () => T) => T
  ) {}

  static ensure(db: SyncDatabase): void {
    db.exec(PR_FEEDBACK_TABLES_SQL)
  }

  routeLinks(): PrRouteLinkRow[] {
    return this.db
      .prepare(ROUTE_LINKS_SQL)
      .all()
      .map((row) => ({
        botId: String(row.bot_id),
        chatId: String(row.chat_id),
        itemUid: String(row.uid),
        subject: String(row.ref),
        lastActivityAt: Number(row.last_activity_at)
      }))
  }

  /**
   * Records the object once. False when this bot already has it on this pull request, from any
   * route, chat or read: a resend, a catch-up duplicate, or a route that moved chats.
   */
  admit(input: PrFeedbackObjectInput): boolean {
    // Unwritable, it can't remember: each automation's own event keys are the only dedupe left.
    if (this.readOnly) {
      return true
    }
    return this.transaction(() => {
      const result = this.db
        .prepare(
          `INSERT OR IGNORE INTO pr_feedback_objects
            (bot_id, subject, kind, object_id, review_id, event_commit, outcome, automation_id, admitted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.botId,
          input.subject,
          input.kind,
          input.objectId,
          input.reviewId ?? null,
          input.eventCommit ?? null,
          input.outcome,
          input.automationId ?? null,
          input.at
        )
      return result.changes > 0
    })
  }

  /** Moves an object recorded as held to what it turned out to be. */
  settle(
    key: Pick<PrFeedbackObjectInput, 'botId' | 'subject' | 'kind' | 'objectId'>,
    outcome: PrFeedbackOutcome
  ): void {
    if (this.readOnly) {
      return
    }
    this.transaction(() =>
      this.db
        .prepare(
          `UPDATE pr_feedback_objects SET outcome = ?
           WHERE bot_id = ? AND subject = ? AND kind = ? AND object_id = ?`
        )
        .run(outcome, key.botId, key.subject, key.kind, key.objectId)
    )
  }

  /** An object whose wake never started, so a resend may admit it. */
  forget(key: Pick<PrFeedbackObjectInput, 'botId' | 'subject' | 'kind' | 'objectId'>): void {
    if (this.readOnly) {
      return
    }
    this.transaction(() =>
      this.db
        .prepare(
          'DELETE FROM pr_feedback_objects WHERE bot_id = ? AND subject = ? AND kind = ? AND object_id = ?'
        )
        .run(key.botId, key.subject, key.kind, key.objectId)
    )
  }

  /** Objects whose hold a quit or crash cut short. */
  heldObjects(): Pick<PrFeedbackObjectInput, 'botId' | 'subject' | 'kind' | 'objectId'>[] {
    if (this.readOnly) {
      return []
    }
    return this.db
      .prepare(
        `SELECT bot_id, subject, kind, object_id FROM pr_feedback_objects WHERE outcome = 'held'`
      )
      .all()
      .flatMap((row) => {
        const kind = PR_FEEDBACK_EVENTS.find((entry) => entry === row.kind)
        return kind
          ? [
              {
                botId: String(row.bot_id),
                subject: String(row.subject),
                kind,
                objectId: String(row.object_id)
              }
            ]
          : []
      })
  }

  objectOutcome(
    key: Pick<PrFeedbackObjectInput, 'botId' | 'subject' | 'kind' | 'objectId'>
  ): PrFeedbackOutcome | null {
    if (this.readOnly) {
      return null
    }
    const row = this.db
      .prepare(
        `SELECT outcome FROM pr_feedback_objects
         WHERE bot_id = ? AND subject = ? AND kind = ? AND object_id = ?`
      )
      .get(key.botId, key.subject, key.kind, key.objectId)
    return row && isOutcome(row.outcome) ? row.outcome : null
  }

  /** How far the route's catch-up read has looked, or null before its first. */
  readUntil(botId: string, subject: string): number | null {
    if (this.readOnly) {
      return null
    }
    const row = this.db
      .prepare('SELECT read_until FROM pr_feedback_routes WHERE bot_id = ? AND subject = ?')
      .get(botId, subject)
    return row ? Number(row.read_until) : null
  }

  /** Never moves backwards. */
  markRead(botId: string, subject: string, until: number): void {
    if (this.readOnly) {
      return
    }
    this.transaction(() =>
      this.db
        .prepare(
          `INSERT INTO pr_feedback_routes (bot_id, subject, read_until) VALUES (?, ?, ?)
           ON CONFLICT(bot_id, subject) DO UPDATE SET read_until = MAX(read_until, excluded.read_until)`
        )
        .run(botId, subject, until)
    )
  }

  /** A route that ended: its objects stay, so a reopened PR never re-wakes on them. */
  forgetRoute(botId: string, subject: string): void {
    if (this.readOnly) {
      return
    }
    this.transaction(() =>
      this.db
        .prepare('DELETE FROM pr_feedback_routes WHERE bot_id = ? AND subject = ?')
        .run(botId, subject)
    )
  }
}
