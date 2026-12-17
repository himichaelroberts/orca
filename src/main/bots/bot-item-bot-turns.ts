// The owning bot's own turns as an item's agent time. A turn counts for an item once the bot writes
// to the item from it (add, set, comment, link, close): the write is the one signal that names both
// the item and the chat, so it is kept from the turn's start, read from the chat's journal, and
// ended when the turn ends.
import type {
  AgentJournalRenderItem,
  AgentJournalTurnLifecycle
} from '../../shared/agent-session/journal/agent-session-journal-types'
import { isRootAgentJournalItem } from '../../shared/agent-session/journal/agent-session-journal-producer'
import { readAgentJournalTurn } from '../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type { TurnEndedRows } from '../native-chat/agent-session-wire/structured-agent-session-turn-context'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { BotItemsRemote } from './bot-items-ops'
import type { BotItemBotTurnRecord } from './bot-item-timeline-tables'

/** A session's running root turn; null when none runs. Rejects when its journal cannot be read. */
export type BotRunningTurnRead = (
  sessionId: string
) => Promise<{ turnId: string; startedAt: number | null } | null>

/** The turn a journal row holds, when it is a root turn. */
export function rootTurnOf(item: AgentJournalRenderItem): AgentJournalTurnLifecycle | null {
  return isRootAgentJournalItem(item) ? readAgentJournalTurn(item.body) : null
}

/** This host's chats as their journals say; with no native-chat host, nothing runs. */
export const readHostRunningBotTurn: BotRunningTurnRead = async (sessionId) => {
  const host = getStructuredAgentSessionHost()
  const running = host
    ? await (await host.journalReads(sessionId)).runningTurn({ root: true })
    : null
  const turn = running ? readAgentJournalTurn(running.item.body) : null
  // A running row's own write is its open when the provider named no start.
  return running
    ? { turnId: running.turnId, startedAt: (turn && botTurnStart(turn)) ?? running.item.observedAt }
    : null
}

/** When a turn began: the send that opened it, or the provider's open. */
export function botTurnStart(turn: AgentJournalTurnLifecycle): number | null {
  return turn.requestedAt ?? turn.startedAt ?? null
}

/** A bot's write to an item from a running turn of its chat: the item keeps that turn. A write from
 *  no running turn keeps nothing. */
export async function noteBotItemTurn(
  store: Pick<BotItemsRemote, 'recordBotTurn'>,
  runningTurn: BotRunningTurnRead,
  write: { itemUid: string; chatId: string; sessionId: string; at: number }
): Promise<void> {
  const running = await runningTurn(write.sessionId)
  if (running) {
    await store.recordBotTurn({
      itemUid: write.itemUid,
      chatId: write.chatId,
      sessionId: write.sessionId,
      turnId: running.turnId,
      startedAt: Math.min(running.startedAt ?? write.at, write.at)
    })
  }
}

/** A bot session's turn ended: items it wrote to end their turn where its journal row ends it. A row
 *  with no end leaves them open for the next timeline read to settle. */
export async function endBotItemTurn(
  store: Pick<BotItemsRemote, 'hasBotTurnsToEnd' | 'endBotTurn'>,
  sessionId: string,
  turnId: string,
  readItems: (since: number | null) => Promise<TurnEndedRows>
): Promise<void> {
  if (!(await store.hasBotTurnsToEnd(sessionId, turnId))) {
    return
  }
  const { items } = await readItems(null)
  const row = items.find((item) => rootTurnOf(item)?.turnId === turnId)
  const turn = row && rootTurnOf(row)
  if (!row || !turn || turn.state === 'running') {
    return
  }
  const endedAt =
    turn.completedAt ??
    (turn.startedAt !== undefined && turn.durationMs !== undefined
      ? turn.startedAt + turn.durationMs
      : // The ended row's own write: when the host heard the end.
        row.observedAt)
  await store.endBotTurn({ sessionId, turnId, startedAt: botTurnStart(turn), endedAt })
}

/** The item's turns as they stand: an open one whose turn no longer runs (its end went unheard) is
 *  closed at its chat's last write to the item. One whose journal cannot be read now is closed the
 *  same way; a later end of that turn still corrects it. */
export async function settleOpenBotItemTurns(
  store: Pick<BotItemsRemote, 'closeLostBotTurns'>,
  runningTurn: BotRunningTurnRead,
  turns: readonly BotItemBotTurnRecord[]
): Promise<boolean> {
  const open = turns.filter((turn) => turn.endedAt === null)
  const running = new Map<string, Promise<string | null>>()
  const lost: BotItemBotTurnRecord[] = []
  for (const turn of open) {
    let read = running.get(turn.sessionId)
    if (!read) {
      read = runningTurn(turn.sessionId).then(
        (found) => found?.turnId ?? null,
        () => null
      )
      running.set(turn.sessionId, read)
    }
    if ((await read) !== turn.turnId) {
      lost.push(turn)
    }
  }
  if (lost.length > 0) {
    await store.closeLostBotTurns(lost)
  }
  return lost.length > 0
}
