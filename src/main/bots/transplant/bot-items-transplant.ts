// Writes a transplanted bot's item rows into this profile's items file, in the bots DB worker, as one
// transaction. Uids, numbers and event ids are kept: memory and transcripts cite numbers, and event data
// cites event ids. Any clash refuses the whole import.
import type SyncDatabase from '../../sqlite/sync-database'
import { closeLostBotItemTurn } from '../bot-item-timeline-tables'
import {
  BOT_TRANSPLANT_ITEM_TABLES,
  botTransplantRows,
  type BotTransplantItemTable,
  type BotTransplantRow
} from '../../../shared/bots/transplant/bot-transplant-bundle'

import type { BotItemsTransplantResult } from '../../../shared/bots/transplant/bot-transplant-report'

export type { BotItemsTransplantResult }

export type BotItemsTransplantRows = Record<BotTransplantItemTable, BotTransplantRow[]>

export function importBotItemsTransplant(
  db: SyncDatabase,
  transaction: (write: () => void) => void,
  bundleRows: BotItemsTransplantRows,
  dryRun: boolean
): BotItemsTransplantResult {
  const columns = new Map(
    BOT_TRANSPLANT_ITEM_TABLES.map((table) => [table, tableColumns(db, table)] as const)
  )
  // Caches, not records: items' triggers fill open_chat_items (or it is built on first read), and
  // waiting asks are paired from events again wherever this profile has no table for them yet.
  const rows = {
    ...bundleRows,
    open_chat_items: [],
    item_waiting_asks: columns.get('item_waiting_asks') ? bundleRows.item_waiting_asks : [],
    // Host-wide rows: a chat name or a sleep this profile already holds stays as it is.
    item_chat_names: columns.get('item_chat_names')
      ? bundleRows.item_chat_names.filter(
          (row) =>
            !db
              .prepare('SELECT 1 FROM item_chat_names WHERE chat_id = ?')
              .get(sqlValue(row.chat_id))
        )
      : bundleRows.item_chat_names,
    host_offline_gaps: columns.get('host_offline_gaps')
      ? bundleRows.host_offline_gaps.filter(
          (row) =>
            !db
              .prepare('SELECT 1 FROM host_offline_gaps WHERE started_at < ? AND ended_at > ?')
              .get(sqlValue(row.ended_at), sqlValue(row.started_at))
        )
      : bundleRows.host_offline_gaps
  }
  const unknownColumns = BOT_TRANSPLANT_ITEM_TABLES.flatMap((table) => {
    const known = columns.get(table)
    const seen = new Set(rows[table].flatMap((row) => Object.keys(row)))
    return known === null || known === undefined
      ? rows[table].length > 0
        ? [`${table}.*`]
        : []
      : [...seen].filter((column) => !known.includes(column)).map((column) => `${table}.${column}`)
  })
  const clashes = {
    uids: countExisting(db, 'SELECT 1 FROM items WHERE uid = ?', rows.items, 'uid'),
    numbers: countExisting(db, 'SELECT 1 FROM items WHERE number = ?', rows.items, 'number'),
    eventIds: countExisting(db, 'SELECT 1 FROM item_events WHERE id = ?', rows.item_events, 'id'),
    prWatches: columns.get('bot_pr_watches')
      ? rows.bot_pr_watches.filter((row) =>
          db
            .prepare('SELECT 1 FROM bot_pr_watches WHERE bot_id = ? AND pr_subject = ?')
            .get(sqlValue(row.bot_id), sqlValue(row.pr_subject))
        ).length
      : 0
  }
  const blocked = unknownColumns.length > 0 || Object.values(clashes).some((count) => count > 0)
  const counts = Object.fromEntries(
    BOT_TRANSPLANT_ITEM_TABLES.map((table) => [table, rows[table].length])
  ) satisfies Record<string, number>
  const newestNumber = (): number =>
    Number(
      botTransplantRows([db.prepare('SELECT MAX(number) AS newest FROM items').get()])[0]?.newest ??
        0
    )
  const result = (written: boolean): BotItemsTransplantResult => ({
    written,
    counts: { ...emptyCounts(), ...counts },
    clashes,
    unknownColumns,
    newestNumberAfter: written
      ? newestNumber()
      : Math.max(newestNumber(), ...rows.items.map((row) => Number(row.number) || 0))
  })
  if (dryRun || blocked) {
    return result(false)
  }
  transaction(() => {
    // Items first: item_links' trigger reads an item's status to fill active_item_links.
    for (const table of BOT_TRANSPLANT_ITEM_TABLES) {
      for (const row of rows[table]) {
        insertRow(db, table, row)
      }
    }
    // A turn still open in the source runs on there, never here: it ends at its last write.
    for (const row of rows.item_bot_turns.filter((turn) => turn.ended_at === null)) {
      closeLostBotItemTurn(db, {
        itemUid: String(row.item_uid),
        sessionId: String(row.session_id),
        turnId: String(row.turn_id)
      })
    }
  })
  return result(true)
}

function emptyCounts(): Record<BotTransplantItemTable, number> {
  return {
    items: 0,
    item_events: 0,
    item_links: 0,
    item_waiting_asks: 0,
    open_chat_items: 0,
    bot_pr_watches: 0,
    item_worker_runs: 0,
    item_bot_turns: 0,
    item_chat_names: 0,
    host_offline_gaps: 0
  }
}

/** null: the table does not exist yet in this profile. */
function tableColumns(db: SyncDatabase, table: string): string[] | null {
  const names = botTransplantRows(db.prepare(`PRAGMA table_info(${table})`).all())
    .map((row) => row.name)
    .filter((name): name is string => typeof name === 'string')
  return names.length > 0 ? names : null
}

function countExisting(
  db: SyncDatabase,
  sql: string,
  rows: readonly BotTransplantRow[],
  column: string
): number {
  const statement = db.prepare(sql)
  return rows.filter((row) => statement.get(sqlValue(row[column]))).length
}

function insertRow(db: SyncDatabase, table: string, row: BotTransplantRow): void {
  const names = Object.keys(row)
  db.prepare(
    `INSERT INTO ${table} (${names.map((name) => `"${name}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`
  ).run(...names.map((name) => sqlValue(row[name])))
}

function sqlValue(value: unknown): string | number | null {
  if (typeof value === 'string' || typeof value === 'number') {
    return value
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0
  }
  if (value === null || value === undefined) {
    return null
  }
  return JSON.stringify(value)
}
