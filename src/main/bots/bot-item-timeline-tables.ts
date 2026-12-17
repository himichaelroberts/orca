// What an item's stats read beyond its event log: each linked worker's runs, kept here as they start
// and settle so they outlive orchestration's cleanup of settled Runs, and when this host was asleep.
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

export type BotItemTimelineRows = {
  statuses: BotItemTimelineStatus[]
  etas: BotItemTimelineEta[]
  runs: BotItemWorkerRunRecord[]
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
  const offline = hasTable(db, 'host_offline_gaps')
    ? db
        .prepare(
          'SELECT started_at, ended_at FROM host_offline_gaps WHERE ended_at > ? ORDER BY started_at'
        )
        .all(since)
        .map((row) => ({ from: Number(row.started_at), to: Number(row.ended_at) }))
    : []
  return { statuses, etas, runs, offline }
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
