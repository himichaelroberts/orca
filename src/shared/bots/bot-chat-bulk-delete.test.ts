import { describe, expect, it, vi } from 'vitest'
import type { BotChatTreeChat } from './bot-chat-tree'
import {
  botChatSelectAllState,
  deleteBotChatsInTurn,
  pruneBotChatSelection,
  toggleAllBotChats,
  type BotChatBulkDeleteOutcome
} from './bot-chat-bulk-delete'

function chat(chatId: string, overrides: Partial<BotChatTreeChat> = {}): BotChatTreeChat {
  return {
    chatId,
    title: chatId,
    origin: 'side',
    live: 'idle',
    lastActiveAt: 1,
    unread: false,
    closed: false,
    running: [],
    runningTotal: 0,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0,
    ...overrides
  }
}

const deleted = async (): Promise<BotChatBulkDeleteOutcome> => ({ outcome: 'deleted' })

describe('bot chat bulk delete', () => {
  // Select all must never take anyone's Home, a running chat, or a terminal run.
  const listed = [
    chat('home', { origin: 'home' }),
    chat('closed-home', { origin: 'home', closed: true }),
    chat('teammate-home', { homeOf: 'Alice' }),
    chat('replying', { live: 'replying' }),
    chat('needs-you', { live: 'needs-you' }),
    chat('run', { origin: 'automation', run: { automationId: 'a', runId: 'r' } }),
    chat('with-workers', { runningTotal: 1 }),
    chat('a'),
    chat('b', { closed: true })
  ]

  it('select all takes only idle, non-Home chats, and toggles back to none', () => {
    const all = toggleAllBotChats(new Set(), listed)
    expect([...all].sort()).toEqual(['a', 'b'])
    expect(botChatSelectAllState(all, listed)).toBe(true)
    expect(botChatSelectAllState(new Set(['a']), listed)).toBe('indeterminate')
    expect([...toggleAllBotChats(all, listed)]).toEqual([])
  })

  it('drops a picked chat once it starts a turn or is no longer shown', () => {
    const picked = new Set(['a', 'b', 'c'])
    const shown = [chat('a', { live: 'replying' }), chat('c')]
    expect([...pruneBotChatSelection(picked, shown)]).toEqual(['c'])
  })

  it('re-reads the list before each delete and never deletes a chat that became live or Home', async () => {
    let chats = [chat('a'), chat('b'), chat('c'), chat('d')]
    const deleteOne = vi.fn(async (chatId: string): Promise<BotChatBulkDeleteOutcome> => {
      // While the first delete runs, b starts a turn and c becomes a Home.
      if (chatId === 'a') {
        chats = [chat('b', { live: 'replying' }), chat('c', { origin: 'home' }), chat('d')]
      }
      return { outcome: 'deleted' }
    })
    const report = await deleteBotChatsInTurn(['a', 'b', 'c', 'd', 'gone'], () => chats, deleteOne)
    expect(deleteOne.mock.calls.map(([id]) => id)).toEqual(['a', 'd'])
    expect(report).toEqual({
      deleted: ['a', 'd'],
      skipped: [
        { chatId: 'b', reason: 'running' },
        { chatId: 'c', reason: 'home' },
        { chatId: 'gone', reason: 'gone' }
      ],
      refused: []
    })
  })

  it('counts not-found as deleted and keeps going past a refusal or a failed call', async () => {
    const chats = [chat('a'), chat('b'), chat('c'), chat('d')]
    const outcomes: Record<string, () => Promise<BotChatBulkDeleteOutcome>> = {
      a: async () => ({ outcome: 'refused', reason: 'not-found' }),
      b: async () => ({ outcome: 'refused', reason: 'workers' }),
      c: async () => {
        throw new Error('host down')
      },
      d: deleted
    }
    const report = await deleteBotChatsInTurn(
      ['a', 'b', 'c', 'd'],
      () => chats,
      (id) => outcomes[id]!()
    )
    expect(report).toEqual({
      deleted: ['a', 'd'],
      skipped: [],
      refused: [
        { chatId: 'b', reason: 'workers' },
        { chatId: 'c', reason: 'failed' }
      ]
    })
  })
})
