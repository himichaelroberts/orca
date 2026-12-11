// The Chats tab's select mode: which chats a bulk delete may take, and the delete run itself.
// A bulk pick never takes a Home or a chat mid-turn; those go one at a time from the row's menu.
import type { OrcaChatDeleteRefusal } from '../agent-session/chat-deletion/orca-chat-delete'
import { botChatOffersDelete, type BotChatTreeChat } from './bot-chat-tree'

/** `home`: anyone's Home Chat; `running`: replying or waiting on someone; `workers`: workers it
 *  started still run; `menu-only`: no chat to delete (a terminal run), or one the row's menu doesn't
 *  offer; `gone`: no longer listed. */
export type BotChatBulkSkip = 'home' | 'running' | 'workers' | 'menu-only' | 'gone'

export function botChatBulkSkipReason(chat: BotChatTreeChat | undefined): BotChatBulkSkip | null {
  if (!chat) {
    return 'gone'
  }
  if (chat.origin === 'home' || chat.homeOf !== undefined) {
    return 'home'
  }
  if (!botChatOffersDelete(chat)) {
    return 'menu-only'
  }
  if (chat.live !== 'idle') {
    return 'running'
  }
  return chat.running.length > 0 || chat.runningTotal > 0 ? 'workers' : null
}

export function botChatBulkSelectable(chat: BotChatTreeChat): boolean {
  return botChatBulkSkipReason(chat) === null
}

/** The selection kept to chats still shown and still selectable: one hidden by a search or a fold,
 *  or that starts a turn, drops out, so a delete only takes rows the owner sees checked. */
export function pruneBotChatSelection(
  selected: ReadonlySet<string>,
  shown: readonly BotChatTreeChat[]
): ReadonlySet<string> {
  const kept = new Set(
    shown
      .filter((chat) => selected.has(chat.chatId) && botChatBulkSelectable(chat))
      .map((c) => c.chatId)
  )
  return kept.size === selected.size ? selected : kept
}

/** Select all over the shown chats: every selectable one, or none once all of them are. */
export function toggleAllBotChats(
  selected: ReadonlySet<string>,
  shown: readonly BotChatTreeChat[]
): ReadonlySet<string> {
  const selectable = shown.filter(botChatBulkSelectable).map((chat) => chat.chatId)
  const next = new Set(selected)
  if (selectable.length > 0 && selectable.every((id) => selected.has(id))) {
    for (const id of selectable) {
      next.delete(id)
    }
  } else {
    for (const id of selectable) {
      next.add(id)
    }
  }
  return next
}

export function botChatSelectAllState(
  selected: ReadonlySet<string>,
  shown: readonly BotChatTreeChat[]
): boolean | 'indeterminate' {
  const selectable = shown.filter(botChatBulkSelectable)
  const picked = selectable.filter((chat) => selected.has(chat.chatId)).length
  return picked === 0 ? false : picked === selectable.length ? true : 'indeterminate'
}

export type BotChatBulkDeleteOutcome =
  | { outcome: 'deleted' }
  | { outcome: 'refused'; reason: OrcaChatDeleteRefusal }
  | { outcome: 'failed' }

export type BotChatBulkDeleteReport = {
  deleted: string[]
  skipped: { chatId: string; reason: BotChatBulkSkip }[]
  refused: { chatId: string; reason: OrcaChatDeleteRefusal | 'failed' }[]
}

/** Deletes one chat at a time, reading the list again before each: a chat that started a turn or
 *  became a Home since it was picked is skipped, never stopped. */
export async function deleteBotChatsInTurn(
  chatIds: readonly string[],
  currentChats: () => readonly BotChatTreeChat[],
  deleteOne: (chatId: string) => Promise<BotChatBulkDeleteOutcome>
): Promise<BotChatBulkDeleteReport> {
  const report: BotChatBulkDeleteReport = { deleted: [], skipped: [], refused: [] }
  for (const chatId of chatIds) {
    const skip = botChatBulkSkipReason(currentChats().find((chat) => chat.chatId === chatId))
    if (skip) {
      report.skipped.push({ chatId, reason: skip })
      continue
    }
    const result = await deleteOne(chatId).catch((): BotChatBulkDeleteOutcome => ({
      outcome: 'failed'
    }))
    // Not found: another delete got there first, so the chat is gone all the same.
    if (
      result.outcome === 'deleted' ||
      (result.outcome === 'refused' && result.reason === 'not-found')
    ) {
      report.deleted.push(chatId)
    } else {
      report.refused.push({
        chatId,
        reason: result.outcome === 'refused' ? result.reason : 'failed'
      })
    }
  }
  return report
}
