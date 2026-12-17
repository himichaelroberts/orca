import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../../shared/agent-session/journal/agent-session-journal-types'
import type { TurnEndedRows } from '../native-chat/agent-session-wire/structured-agent-session-turn-context'
import { endBotItemTurn, noteBotItemTurn, settleOpenBotItemTurns } from './bot-item-bot-turns'
import type { BotItemBotActor } from './bot-items-input'
import type { BotItemsRemote } from './bot-items-ops'
import { BotItemsStore } from './bot-items-store'

const BOT: BotItemBotActor = { kind: 'bot', botId: 'bot', chatId: 'home' }
const SESSION = 'home-session'

/** The store as the main side calls it. */
function remote(store: BotItemsStore) {
  return {
    recordBotTurn: async (...a: Parameters<BotItemsStore['recordBotTurn']>) =>
      store.recordBotTurn(...a),
    hasBotTurnsToEnd: async (id: string, turnId: string) => store.hasBotTurnsToEnd(id, turnId),
    endBotTurn: async (...a: Parameters<BotItemsStore['endBotTurn']>) => store.endBotTurn(...a),
    closeLostBotTurns: async (...a: Parameters<BotItemsStore['closeLostBotTurns']>) =>
      store.closeLostBotTurns(...a)
  } satisfies Partial<BotItemsRemote>
}

const running =
  (turnId: string | null, startedAt = 0) =>
  async () =>
    turnId === null ? null : { turnId, startedAt }

/** A turn end's journal rows: just the ended turn's root row. */
const ended =
  (turnId: string, requestedAt: number, completedAt: number) =>
  async (): Promise<TurnEndedRows> => {
    const row: AgentJournalRenderItem = {
      itemId: `turn-${turnId}`,
      revision: 1,
      sequence: 1,
      observedAt: completedAt,
      body: { kind: 'turn', turnId, state: 'completed', requestedAt, completedAt }
    }
    return { items: [row], openerIds: new Map() }
  }

describe('item bot turns', () => {
  const stores: BotItemsStore[] = []
  const dirs: string[] = []
  afterEach(() => {
    stores.splice(0).forEach((store) => store.dispose())
    dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  })

  function open(path = ':memory:'): BotItemsStore {
    const store = BotItemsStore.open(path)
    stores.push(store)
    return store
  }

  function add(store: BotItemsStore, at: number): string {
    return store.add(
      {
        ownerBotId: BOT.botId,
        chatId: BOT.chatId,
        source: { kind: 'home', title: null },
        title: 'Ship it',
        status: 'working',
        links: []
      },
      BOT,
      at
    ).uid
  }

  const write = (uid: string, at: number) => ({
    itemUid: uid,
    chatId: BOT.chatId,
    sessionId: SESSION,
    at
  })

  it('keeps a turn from its start through the end its journal row gives', async () => {
    const store = open()
    const uid = add(store, 5_000)
    await noteBotItemTurn(remote(store), running('t1', 1_000), write(uid, 5_000))
    expect(store.timeline(uid)!.botTurns).toMatchObject([
      { turnId: 't1', startedAt: 1_000, endedAt: null }
    ])
    await endBotItemTurn(remote(store), SESSION, 't1', ended('t1', 1_000, 195_000))
    expect(store.timeline(uid)!.botTurns).toMatchObject([
      { chatId: 'home', sessionId: SESSION, turnId: 't1', startedAt: 1_000, endedAt: 195_000 }
    ])
  })

  it('ends a turn a newer one superseded where the newer one started', async () => {
    const store = open()
    const uid = add(store, 2_000)
    await noteBotItemTurn(remote(store), running('t1', 1_000), write(uid, 2_000))
    await noteBotItemTurn(remote(store), running('t2', 9_000), write(uid, 10_000))
    await endBotItemTurn(remote(store), SESSION, 't2', ended('t2', 9_000, 20_000))
    expect(store.timeline(uid)!.botTurns.map((t) => [t.turnId, t.startedAt, t.endedAt])).toEqual([
      ['t1', 1_000, 9_000],
      ['t2', 9_000, 20_000]
    ])
  })

  it('never lets an older turn’s late end close a newer running one', async () => {
    const store = open()
    const uid = add(store, 2_000)
    await noteBotItemTurn(remote(store), running('t1', 1_000), write(uid, 2_000))
    await noteBotItemTurn(remote(store), running('t2', 9_000), write(uid, 10_000))
    await endBotItemTurn(remote(store), SESSION, 't1', ended('t1', 1_000, 8_000))
    expect(store.timeline(uid)!.botTurns.map((t) => [t.turnId, t.endedAt])).toEqual([
      ['t1', 8_000],
      ['t2', null]
    ])
  })

  it('closes a turn whose end went unheard at its last write, not now, and a heard end corrects it', async () => {
    const store = open()
    const uid = add(store, 2_000)
    await noteBotItemTurn(remote(store), running('t1', 1_000), write(uid, 2_000))
    store.comment(uid, 'progress', BOT, [], 7_000)
    // Still running: nothing settles.
    expect(
      await settleOpenBotItemTurns(remote(store), running('t1'), store.timeline(uid)!.botTurns)
    ).toBe(false)
    // The host restarted mid-turn: the chat runs nothing now.
    expect(
      await settleOpenBotItemTurns(remote(store), running(null), store.timeline(uid)!.botTurns)
    ).toBe(true)
    expect(store.timeline(uid)!.botTurns[0]).toMatchObject({ startedAt: 1_000, endedAt: 7_000 })
    await endBotItemTurn(remote(store), SESSION, 't1', ended('t1', 1_000, 8_000))
    expect(store.timeline(uid)!.botTurns[0]).toMatchObject({ endedAt: 8_000 })
  })

  it('keeps turns across a restart, and settles one left open by it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-item-bot-turns-'))
    dirs.push(dir)
    const path = join(dir, 'bot-items.sqlite')
    const first = open(path)
    const uid = add(first, 2_000)
    await noteBotItemTurn(remote(first), running('t1', 1_000), write(uid, 2_000))
    await endBotItemTurn(remote(first), SESSION, 't1', ended('t1', 1_000, 60_000))
    await noteBotItemTurn(remote(first), running('t2', 100_000), write(uid, 130_000))
    first.comment(uid, 'progress', BOT, [], 130_000)
    first.dispose()
    stores.splice(stores.indexOf(first), 1)

    const reopened = open(path)
    const turns = reopened.timeline(uid)!.botTurns
    expect(turns.map((t) => [t.turnId, t.startedAt, t.endedAt])).toEqual([
      ['t1', 1_000, 60_000],
      ['t2', 100_000, null]
    ])
    await settleOpenBotItemTurns(remote(reopened), running(null), turns)
    expect(reopened.timeline(uid)!.botTurns[1]).toMatchObject({ endedAt: 130_000 })
  })
})
