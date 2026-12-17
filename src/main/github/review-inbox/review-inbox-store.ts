// Review requests on this host (review-inbox.sqlite in the profile folder), keyed by (account, host, PR).
// Opened only in the bots DB worker, so its SQL never runs on Electron main.
// GitHub's state is the reconciler's to write; read and snooze are the owner's marks. Never synced to Orca Cloud.
import SyncDatabase from '../../sqlite/sync-database'
import { hardenSqliteDatabaseFiles } from '../../sqlite/harden-database-files'
import {
  parseReviewRequestKey,
  reviewRequestKey,
  REVIEW_MARK_RETENTION_MS,
  REVIEW_RESOLVED_TAIL_MS,
  type ReviewInboxMark,
  type ReviewRequestGitHubState,
  type ReviewRequestKey,
  type ReviewRequestRow
} from '../../../shared/github/review-inbox/review-inbox-types'

const SCHEMA = `CREATE TABLE IF NOT EXISTS review_requests (
  account TEXT NOT NULL,
  host TEXT NOT NULL,
  pr_key TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  orca_url TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  checked_at INTEGER NOT NULL,
  resolved_at INTEGER,
  github TEXT NOT NULL,
  read_at INTEGER,
  snoozed_until INTEGER,
  PRIMARY KEY (account, host, pr_key)
)`

type Row = Record<string, unknown>

const num = (value: unknown): number | null => (typeof value === 'number' ? value : null)

function rowOf(raw: Row): ReviewRequestRow | null {
  const pr = parseReviewRequestKey(String(raw.pr_key))
  if (!pr) {
    return null
  }
  const github: ReviewRequestGitHubState = JSON.parse(String(raw.github))
  return {
    key: reviewRequestKey(pr.owner, pr.repo, pr.number),
    account: String(raw.account),
    host: String(raw.host),
    title: String(raw.title),
    url: String(raw.url),
    orcaUrl: String(raw.orca_url),
    firstSeenAt: Number(raw.first_seen_at),
    checkedAt: Number(raw.checked_at),
    resolvedAt: num(raw.resolved_at),
    github,
    attention: { readAt: num(raw.read_at), snoozedUntil: num(raw.snoozed_until) }
  }
}

export class ReviewInboxStore {
  private constructor(private readonly db: SyncDatabase) {
    db.exec(SCHEMA)
  }

  static open(path: string): ReviewInboxStore {
    const db = new SyncDatabase(path)
    if (path !== ':memory:') {
      db.pragma('journal_mode = WAL')
      db.pragma('busy_timeout = 5000')
    }
    const store = new ReviewInboxStore(db)
    hardenSqliteDatabaseFiles(path)
    return store
  }

  /** Every row of the account on this host, resolved ones included: the reconciler diffs against them. */
  rowsOf(account: string, host: string): ReviewRequestRow[] {
    return this.db
      .prepare('SELECT * FROM review_requests WHERE account = ? AND host = ?')
      .all(account, host)
      .flatMap((raw) => rowOf(raw) ?? [])
  }

  /** What the inbox lists: requested rows, and resolved ones from the last day. */
  listed(now: number): ReviewRequestRow[] {
    return this.db
      .prepare(
        'SELECT * FROM review_requests WHERE resolved_at IS NULL OR resolved_at > ? ORDER BY first_seen_at DESC'
      )
      .all(now - REVIEW_RESOLVED_TAIL_MS)
      .flatMap((raw) => rowOf(raw) ?? [])
  }

  /** Writes GitHub's side of each row; the attention marks stay the owner's. */
  upsert(rows: readonly ReviewRequestRow[]): void {
    if (rows.length === 0) {
      return
    }
    const statement = this.db.prepare(
      `INSERT INTO review_requests
         (account, host, pr_key, title, url, orca_url, first_seen_at, checked_at, resolved_at, github, read_at, snoozed_until)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
       ON CONFLICT (account, host, pr_key) DO UPDATE SET
         title = excluded.title, url = excluded.url, orca_url = excluded.orca_url,
         checked_at = excluded.checked_at, resolved_at = excluded.resolved_at, github = excluded.github`
    )
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const row of rows) {
        statement.run(
          row.account,
          row.host,
          row.key,
          row.title,
          row.url,
          row.orcaUrl,
          row.firstSeenAt,
          row.checkedAt,
          row.resolvedAt,
          JSON.stringify(row.github)
        )
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** Local attention only; nothing here reaches GitHub. Snoozing marks the card read too. */
  mark(
    target: { account: string; host: string; key: ReviewRequestKey },
    mark: ReviewInboxMark,
    now: number
  ): boolean {
    const where = 'WHERE account = ? AND host = ? AND pr_key = ?'
    const args = [target.account, target.host, target.key] as const
    const run = (set: string, ...values: (number | null)[]): boolean =>
      Number(
        this.db.prepare(`UPDATE review_requests SET ${set} ${where}`).run(...values, ...args)
          .changes
      ) > 0
    switch (mark.kind) {
      case 'read':
        return run('read_at = ?', now)
      case 'unread':
        return run('read_at = NULL')
      case 'snooze':
        return run('snoozed_until = ?, read_at = ?', mark.until, now)
      case 'unsnooze':
        return run('snoozed_until = NULL')
    }
  }

  /** Forgets resolved rows, and their marks, once a re-request could no longer use them. */
  prune(now: number): void {
    this.db
      .prepare('DELETE FROM review_requests WHERE resolved_at IS NOT NULL AND resolved_at < ?')
      .run(now - REVIEW_MARK_RETENTION_MS)
  }

  shrinkMemory(): void {
    try {
      this.db.pragma('shrink_memory')
    } catch {
      // Best-effort release of idle SQLite page cache.
    }
  }

  dispose(): void {
    this.db.close()
  }
}
