// Every post a review bot made on a routed pull request, in the order Orca saw them: enough to tell a
// finding re-posted on the same commit (noise) from one that survived a fix or came back.
import type SyncDatabase from '../../sqlite/sync-database'

export type PrBotPost = {
  botId: string
  subject: string
  author: string
  kind: string
  objectId: string
  postedOn: string | null
  /** Path, line and normalized body of an inline finding; null for anything else. */
  fingerprint: string | null
  /** A full review run by its author on `postedOn`. */
  isRun: boolean
}

export type PrBotRecurrence = 'new' | 'same_head' | 'persists' | 'reintroduced'

export const PR_FEEDBACK_BOT_POSTS_SQL = `
  CREATE TABLE IF NOT EXISTS pr_feedback_bot_posts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    bot_id TEXT NOT NULL,
    subject TEXT NOT NULL COLLATE NOCASE,
    author TEXT NOT NULL COLLATE NOCASE,
    kind TEXT NOT NULL,
    object_id TEXT NOT NULL,
    posted_on TEXT,
    fingerprint TEXT,
    is_run INTEGER NOT NULL,
    UNIQUE (bot_id, subject, kind, object_id)
  );
  CREATE INDEX IF NOT EXISTS idx_pr_feedback_bot_posts_author
    ON pr_feedback_bot_posts(bot_id, subject, author, seq);
`

export class PrFeedbackBotPosts {
  constructor(
    private readonly db: SyncDatabase,
    private readonly readOnly: boolean,
    private readonly transaction: <T>(write: () => T) => T
  ) {}

  static ensure(db: SyncDatabase): void {
    db.exec(PR_FEEDBACK_BOT_POSTS_SQL)
  }

  /**
   * Records the post once and reads it against its author's earlier ones. Its own row is never an
   * earlier one, so screening it again (a resend, a held object resumed) answers the same.
   */
  record(post: PrBotPost): PrBotRecurrence {
    if (this.readOnly) {
      return 'new'
    }
    return this.transaction(() => {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO pr_feedback_bot_posts
            (bot_id, subject, author, kind, object_id, posted_on, fingerprint, is_run)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          post.botId,
          post.subject,
          post.author,
          post.kind,
          post.objectId,
          post.postedOn,
          post.fingerprint,
          post.isRun ? 1 : 0
        )
      if (!post.fingerprint) {
        return 'new'
      }
      const own = this.db
        .prepare(
          `SELECT seq, posted_on FROM pr_feedback_bot_posts
           WHERE bot_id = ? AND subject = ? AND kind = ? AND object_id = ?`
        )
        .get(post.botId, post.subject, post.kind, post.objectId)
      if (!own) {
        return 'new'
      }
      const scope = [post.botId, post.subject, post.author] as const
      const earlier = this.db
        .prepare(
          `SELECT seq, posted_on FROM pr_feedback_bot_posts
           WHERE bot_id = ? AND subject = ? AND author = ? AND fingerprint = ? AND seq < ?
           ORDER BY seq`
        )
        .all(...scope, post.fingerprint, own.seq)
      if (earlier.length === 0) {
        return 'new'
      }
      const postedOn = own.posted_on ?? null
      if (postedOn !== null && earlier.some((row) => row.posted_on === postedOn)) {
        return 'same_head'
      }
      const last = earlier.at(-1)
      if (!last) {
        return 'new'
      }
      // A run on a commit between the two that didn't post it: the finding was gone, then came back.
      const absentBetween = this.db
        .prepare(
          `SELECT 1 FROM pr_feedback_bot_posts
           WHERE bot_id = ? AND subject = ? AND author = ? AND is_run = 1 AND seq > ? AND seq < ?
             AND posted_on IS NOT NULL AND posted_on IS NOT ? AND posted_on IS NOT ?
           LIMIT 1`
        )
        .get(...scope, last.seq, own.seq, last.posted_on ?? null, postedOn)
      return absentBetween ? 'reintroduced' : 'persists'
    })
  }
}
