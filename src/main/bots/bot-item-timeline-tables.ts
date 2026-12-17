// What an item's stats read beyond its event log: each linked worker's runs, kept here as they start
// and settle so they outlive orchestration's cleanup of settled Runs; the owning bot's own turns that
// wrote to the item; and when this host was asleep.
// Open-time tables, not a migration step: older builds never read them and keep writing the file.
import type SyncDatabase from '../sqlite/sync-database'
import { BOT_ITEM_STATUSES, botItemEventId, type BotItemStatus } from '../../shared/bots/bot-items'
import { botItemEtaOfData } from '../../shared/bots/bot-item-eta'
import type {
  BotItemOfflineGap,
  BotItemTimelineEta,
  BotItemTimelineStatus
} from '../../shared/bots/bot-item-timeline'
import { json, record } from './bot-items-rows'

export const BOT_ITEM_TIMELINE_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS item_worker_runs (
    item_uid TEXT NOT NULL,
    -- The item's link (a follow-up chain's first Dispatch) and this run's own Dispatch.
    ref TEXT NOT NULL,
    dispatch_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    settled_at INTEGER,
    PRIMARY KEY (item_uid, dispatch_id)
  );
  -- A bot turn that wrote to the item: kept from its first write, ended when the turn ends.
  CREATE TABLE IF NOT EXISTS item_bot_turns (
    item_uid TEXT NOT NULL,
    -- The chat as the item's events name it (its root), and the session whose journal holds the turn.
    chat_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    PRIMARY KEY (item_uid, session_id, turn_id)
  );
  CREATE INDEX IF NOT EXISTS idx_item_bot_turns_session ON item_bot_turns(session_id, turn_id);
  CREATE TABLE IF NOT EXISTS host_offline_gaps (
    started_at INTEGER PRIMARY KEY,
    ended_at INTEGER NOT NULL
  );
`

/** One run of a linked worker as orchestration read it: settled null while it runs. */
export type BotItemWorkerRunRecord = {
  itemUid: string
  ref: string
  dispatchId: string
  startedAt: number
  settledAt: number | null
}

/** One turn of a bot chat that wrote to the item: ended null while it runs. */
export type BotItemBotTurnRecord = {
  itemUid: string
  chatId: string
  sessionId: string
  turnId: string
  startedAt: number
  endedAt: number | null
}

export type BotItemTimelineRows = {
  statuses: BotItemTimelineStatus[]
  etas: BotItemTimelineEta[]
  runs: BotItemWorkerRunRecord[]
  botTurns: BotItemBotTurnRecord[]
  offline: BotItemOfflineGap[]
}

function hasTable(db: SyncDatabase, name: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
  )
}

const statusOf = (value: unknown): BotItemStatus | null =>
  BOT_ITEM_STATUSES.find((status) => status === value) ?? null

/** The item's status moves, ETAs, recorded worker runs, and the host's sleeps since it was made. */
export function readBotItemTimelineRows(
  db: SyncDatabase,
  uid: string,
  since: number
): BotItemTimelineRows {
  const rows = db
    .prepare(
      `SELECT id, kind, json_extract(actor, '$.kind') AS actor_kind, data, created_at
       FROM item_events
       WHERE item_uid = ? AND (kind IN ('made', 'status')
         OR (kind = 'edited' AND json_type(data, '$.eta') IS NOT NULL))
       ORDER BY id`
    )
    .all(uid)
  const statuses: BotItemTimelineStatus[] = []
  const etas: BotItemTimelineEta[] = []
  for (const row of rows) {
    const id = botItemEventId(Number(row.id))
    const at = Number(row.created_at)
    const data = record(json(row, 'data')) ?? {}
    const kind = String(row.kind)
    const to = statusOf(kind === 'made' ? data.status : data.to)
    if (kind !== 'edited' && to) {
      statuses.push({ id, at, from: kind === 'made' ? null : statusOf(data.from), to })
    }
    const eta = botItemEtaOfData(data)
    if (eta !== undefined) {
      etas.push({ id, at, eta, by: row.actor_kind === 'owner' ? 'owner' : 'bot' })
    }
  }
  const runs = hasTable(db, 'item_worker_runs')
    ? db
        .prepare(
          `SELECT ref, dispatch_id, started_at, settled_at FROM item_worker_runs
           WHERE item_uid = ? ORDER BY started_at`
        )
        .all(uid)
        .map((row) => ({
          itemUid: uid,
          ref: String(row.ref),
          dispatchId: String(row.dispatch_id),
          startedAt: Number(row.started_at),
          settledAt: row.settled_at === null ? null : Number(row.settled_at)
        }))
    : []
  const botTurns = hasTable(db, 'item_bot_turns')
    ? db
        .prepare(
          `SELECT chat_id, session_id, turn_id, started_at, ended_at FROM item_bot_turns
           WHERE item_uid = ? ORDER BY started_at`
        )
        .all(uid)
        .map((row) => ({
          itemUid: uid,
          chatId: String(row.chat_id),
          sessionId: String(row.session_id),
          turnId: String(row.turn_id),
          startedAt: Number(row.started_at),
          endedAt: row.ended_at === null ? null : Number(row.ended_at)
        }))
    : []
  const offline = hasTable(db, 'host_offline_gaps')
    ? db
        .prepare(
          'SELECT started_at, ended_at FROM host_offline_gaps WHERE ended_at > ? ORDER BY started_at'
        )
        .all(since)
        .map((row) => ({ from: Number(row.started_at), to: Number(row.ended_at) }))
    : []
  return { statuses, etas, runs, botTurns, offline }
}

/** Keeps each run's start and, once seen, its end; an end is never taken back. */
export function upsertBotItemWorkerRuns(
  db: SyncDatabase,
  runs: readonly BotItemWorkerRunRecord[]
): void {
  const upsert = db.prepare(
    `INSERT INTO item_worker_runs (item_uid, ref, dispatch_id, started_at, settled_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (item_uid, dispatch_id) DO UPDATE SET
       ref = excluded.ref,
       started_at = MIN(started_at, excluded.started_at),
       settled_at = COALESCE(excluded.settled_at, settled_at)`
  )
  for (const run of runs) {
    upsert.run(run.itemUid, run.ref, run.dispatchId, run.startedAt, run.settledAt)
  }
}

export function insertHostOfflineGap(db: SyncDatabase, from: number, to: number): void {
  db.prepare(
    `INSERT INTO host_offline_gaps (started_at, ended_at) VALUES (?, ?)
     ON CONFLICT (started_at) DO UPDATE SET ended_at = MAX(ended_at, excluded.ended_at)`
  ).run(from, to)
}

/** A bot turn wrote to the item: kept from the earliest start seen, and open again, since the turn
 *  is running to write. */
export function upsertBotItemTurn(
  db: SyncDatabase,
  turn: Omit<BotItemBotTurnRecord, 'endedAt'>
): void {
  db.prepare(
    `INSERT INTO item_bot_turns (item_uid, chat_id, session_id, turn_id, started_at, ended_at)
     VALUES (?, ?, ?, ?, ?, NULL)
     ON CONFLICT (item_uid, session_id, turn_id) DO UPDATE SET
       started_at = MIN(started_at, excluded.started_at),
       ended_at = NULL`
  ).run(turn.itemUid, turn.chatId, turn.sessionId, turn.turnId, turn.startedAt)
}

/** Whether a turn end has rows to end: the turn's own (a read may have closed them early) or an
 *  open earlier one of the session. A turn end with none reads no journal. */
export function hasBotItemTurnsToEnd(db: SyncDatabase, sessionId: string, turnId: string): boolean {
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM item_bot_turns
         WHERE session_id = ? AND (turn_id = ? OR ended_at IS NULL) LIMIT 1`
      )
      .get(sessionId, turnId)
  )
}

/** A session's turn ended, as its journal says: it ends there, and any earlier turn of the session
 *  still open (one a newer message superseded) ended by the time it started. `startedAt` null: the
 *  start its rows keep. */
export function endBotItemTurns(
  db: SyncDatabase,
  end: { sessionId: string; turnId: string; startedAt: number | null; endedAt: number }
): void {
  db.prepare(
    `UPDATE item_bot_turns SET started_at = MIN(started_at, COALESCE(?, started_at)),
       ended_at = MAX(started_at, ?)
     WHERE session_id = ? AND turn_id = ?`
  ).run(end.startedAt, end.endedAt, end.sessionId, end.turnId)
  const start =
    end.startedAt ??
    db
      .prepare(
        'SELECT MIN(started_at) AS at FROM item_bot_turns WHERE session_id = ? AND turn_id = ?'
      )
      .get(end.sessionId, end.turnId)?.at
  if (typeof start === 'number') {
    db.prepare(
      `UPDATE item_bot_turns SET ended_at = MAX(started_at, ?)
       WHERE session_id = ? AND turn_id != ? AND ended_at IS NULL AND started_at < ?`
    ).run(start, end.sessionId, end.turnId, start)
  }
}

/** An open turn no longer running whose end was never heard (the host stopped mid-turn): it ends at
 *  its chat's last bot write to the item before the chat's next turn on it, never later. */
export function closeLostBotItemTurn(
  db: SyncDatabase,
  turn: Pick<BotItemBotTurnRecord, 'itemUid' | 'sessionId' | 'turnId'>
): void {
  db.prepare(
    `UPDATE item_bot_turns AS lost SET ended_at = MAX(started_at, COALESCE((
       SELECT MAX(created_at) FROM item_events
       WHERE item_uid = lost.item_uid AND created_at >= lost.started_at
         AND created_at < COALESCE((SELECT MIN(next.started_at) FROM item_bot_turns AS next
           WHERE next.item_uid = lost.item_uid AND next.chat_id = lost.chat_id
             AND next.started_at > lost.started_at), 9e15)
         AND json_extract(actor, '$.kind') = 'bot' AND json_extract(actor, '$.chatId') = lost.chat_id
     ), started_at))
     WHERE item_uid = ? AND session_id = ? AND turn_id = ? AND ended_at IS NULL`
  ).run(turn.itemUid, turn.sessionId, turn.turnId)
}
