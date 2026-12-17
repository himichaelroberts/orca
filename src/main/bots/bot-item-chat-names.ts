// Names of the chats that ran for items, kept as last seen so an item's Stats still names a chat
// once it is deleted. An open-time table, as the timeline's are.
import type SyncDatabase from '../sqlite/sync-database'

export const BOT_ITEM_CHAT_NAMES_SQL = `
  CREATE TABLE IF NOT EXISTS item_chat_names (
    chat_id TEXT PRIMARY KEY,
    title TEXT,
    home INTEGER NOT NULL DEFAULT 0
  );
`

/** A chat's name as kept for the item's Stats, by its root. */
export type BotItemChatNameRecord = { chatId: string; title: string | null; home: boolean }

// A newer build's file this one may not change the schema of can lack it.
const hasNamesTable = (db: SyncDatabase): boolean =>
  Boolean(
    db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'item_chat_names'")
      .get()
  )

/** Keeps each chat's name as it is now, for when the chat is deleted. */
export function upsertBotItemChatNames(
  db: SyncDatabase,
  names: readonly BotItemChatNameRecord[]
): void {
  if (!hasNamesTable(db)) {
    return
  }
  const upsert = db.prepare(
    `INSERT INTO item_chat_names (chat_id, title, home) VALUES (?, ?, ?)
     ON CONFLICT (chat_id) DO UPDATE SET title = COALESCE(excluded.title, title), home = excluded.home`
  )
  for (const name of names) {
    upsert.run(name.chatId, name.title, name.home ? 1 : 0)
  }
}

export function readBotItemChatNames(
  db: SyncDatabase,
  chatIds: readonly string[]
): BotItemChatNameRecord[] {
  if (chatIds.length === 0 || !hasNamesTable(db)) {
    return []
  }
  const read = db.prepare('SELECT chat_id, title, home FROM item_chat_names WHERE chat_id = ?')
  return chatIds.flatMap((chatId) => {
    const row = read.get(chatId)
    return row
      ? [{ chatId, title: typeof row.title === 'string' ? row.title : null, home: row.home === 1 }]
      : []
  })
}
