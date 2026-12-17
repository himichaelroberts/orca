// What a `set` does with `--eta`: refused on a close or a backwards range, and written only when it
// differs from the item's newest ETA, so setting the same one again records nothing.
import type SyncDatabase from '../sqlite/sync-database'
import { isOpenBotItemStatus, type BotItemStatus } from '../../shared/bots/bot-items'
import {
  BOT_ITEM_ETA_MAX_MS,
  botItemEtaOfData,
  type BotItemEta
} from '../../shared/bots/bot-item-eta'
import { BotItemError } from './bot-item-error'
import { json, record } from './bot-items-rows'
import type { BotItemRecord } from './bot-items-schema'

export function assertBotItemEtaInput(eta: BotItemEta | null | undefined): void {
  if (eta && (eta.lowMs > eta.highMs || eta.highMs > BOT_ITEM_ETA_MAX_MS)) {
    throw new BotItemError(
      'invalid_argument',
      '--eta takes a low and a high bound, low first, up to 30 days: e.g. --eta 1h-2h.'
    )
  }
}

/** The ETA this write changes, from and to; null when it sets none or the same one again. */
export function botItemEtaChange(
  db: SyncDatabase,
  item: BotItemRecord,
  eta: BotItemEta | null | undefined,
  status: BotItemStatus | undefined
): { from: BotItemEta | null; to: BotItemEta | null } | null {
  if (eta === undefined) {
    return null
  }
  if (!isOpenBotItemStatus(status ?? item.status)) {
    throw new BotItemError(
      'invalid_argument',
      `--eta is for open work; item ${item.number} ${status ? 'closes with this write' : 'is closed'}.`
    )
  }
  const row = db
    .prepare(
      `SELECT data FROM item_events WHERE item_uid = ? AND json_type(data, '$.eta') IS NOT NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(item.uid)
  const from = row ? (botItemEtaOfData(record(json(row, 'data')) ?? {}) ?? null) : null
  const same =
    from === null
      ? eta === null
      : eta !== null && from.lowMs === eta.lowMs && from.highMs === eta.highMs
  return same ? null : { from, to: eta }
}
