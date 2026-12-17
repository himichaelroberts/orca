import { afterEach, describe, expect, it } from 'vitest'
import type { BotItemBotActor } from './bot-items-input'
import { BotItemsStore } from './bot-items-store'
import SyncDatabase from '../sqlite/sync-database'
import { ensureBotItemTimelineTables, upsertBotItemWorkerRuns } from './bot-item-timeline-tables'

const BOT: BotItemBotActor = { kind: 'bot', botId: 'bot', chatId: 'home' }
const H = 3_600_000

describe('item timeline storage', () => {
  const stores: BotItemsStore[] = []
  afterEach(() => stores.splice(0).forEach((store) => store.dispose()))

  function planned(): { store: BotItemsStore; uid: string } {
    const store = BotItemsStore.open(':memory:')
    stores.push(store)
    const { uid } = store.add(
      {
        ownerBotId: BOT.botId,
        chatId: BOT.chatId,
        source: { kind: 'home', title: null },
        title: 'Ship it',
        status: 'planned',
        links: []
      },
      BOT,
      1_000
    )
    return { store, uid }
  }

  it('keeps an ETA on the move it came with, a revision as an edit older builds show, and both in the timeline', () => {
    const { store, uid } = planned()
    store.set(uid, { status: 'working', eta: { lowMs: H, highMs: 2 * H } }, BOT, 2_000)
    store.set(uid, { eta: { lowMs: H / 2, highMs: H } }, BOT, 3_000)
    expect(store.set(uid, { eta: { lowMs: H / 2, highMs: H } }, BOT, 4_000).unchanged).toBe(true)
    const events = store.events(uid, 0, 10)
    expect(events.find((event) => event.kind === 'status')?.data.eta).toEqual({
      lowMs: H,
      highMs: 2 * H
    })
    expect(events.at(-1)).toMatchObject({
      kind: 'edited',
      data: { fields: { eta: { from: '1–2h', to: '30m–1h' } }, eta: { lowMs: H / 2, highMs: H } }
    })
    const timeline = store.timeline(uid)!
    expect(timeline.statuses.map((move) => [move.from, move.to, move.at])).toEqual([
      [null, 'planned', 1_000],
      ['planned', 'working', 2_000]
    ])
    expect(timeline.etas.map((entry) => [entry.at, entry.eta?.highMs, entry.by])).toEqual([
      [2_000, 2 * H, 'bot'],
      [3_000, H, 'bot']
    ])
  })

  it('refuses an ETA on a close or a backwards range', () => {
    const { store, uid } = planned()
    expect(() => store.set(uid, { status: 'done', eta: { lowMs: H, highMs: H } }, BOT)).toThrow(
      /open work/
    )
    expect(() => store.set(uid, { eta: { lowMs: 2 * H, highMs: H } }, BOT)).toThrow(/low first/)
  })

  it('keeps a worker run’s end once seen, and its earliest start', () => {
    const { store, uid } = planned()
    const run = { itemUid: uid, ref: 'ctx_a', dispatchId: 'ctx_a' }
    store.recordWorkerRuns([{ ...run, startedAt: 5_000, settledAt: null }])
    store.recordWorkerRuns([{ ...run, startedAt: 5_000, settledAt: 9_000 }])
    store.recordWorkerRuns([{ ...run, startedAt: 6_000, settledAt: null }])
    expect(store.timeline(uid)!.runs).toEqual([
      { ...run, startedAt: 5_000, settledAt: 9_000, fromChat: null }
    ])
  })

  it('reads only the host sleeps that end after the item was made', () => {
    const { store, uid } = planned()
    store.recordOfflineGap(100, 900)
    store.recordOfflineGap(1_500, 2_500)
    expect(store.timeline(uid)!.offline).toEqual([{ from: 1_500, to: 2_500 }])
  })

  it('keeps the first chat known to start a run through later reads that know it no better', () => {
    const { store, uid } = planned()
    const run = { itemUid: uid, ref: 'ctx_a', dispatchId: 'ctx_a', startedAt: 5_000 }
    store.recordWorkerRuns([{ ...run, settledAt: null, fromChat: 'home' }])
    store.recordWorkerRuns([{ ...run, settledAt: null, fromChat: null }])
    store.recordWorkerRuns([{ ...run, settledAt: 9_000, fromChat: 'later-session' }])
    expect(store.timeline(uid)!.runs).toEqual([{ ...run, settledAt: 9_000, fromChat: 'home' }])
  })

  it('adds the run’s chat to a file an older build made, keeping its runs', () => {
    const db = new SyncDatabase(':memory:')
    try {
      db.exec(`CREATE TABLE item_worker_runs (item_uid TEXT NOT NULL, ref TEXT NOT NULL,
        dispatch_id TEXT NOT NULL, started_at INTEGER NOT NULL, settled_at INTEGER,
        PRIMARY KEY (item_uid, dispatch_id));
        INSERT INTO item_worker_runs VALUES ('i', 'ctx_a', 'ctx_a', 1, 2);`)
      ensureBotItemTimelineTables(db)
      ensureBotItemTimelineTables(db)
      upsertBotItemWorkerRuns(db, [
        {
          itemUid: 'i',
          ref: 'ctx_a',
          dispatchId: 'ctx_a',
          startedAt: 1,
          settledAt: 2,
          fromChat: 'c'
        }
      ])
      expect(db.prepare('SELECT from_chat, settled_at FROM item_worker_runs').all()).toEqual([
        { from_chat: 'c', settled_at: 2 }
      ])
    } finally {
      db.close()
    }
  })

  it('reads the 🕒 title history, the owner’s own writes but not a teammate’s, and when links were made', () => {
    const { store, uid } = planned()
    store.set(uid, { title: '🕒 Wait on Dana' }, BOT, 2_000)
    store.link(uid, [{ kind: 'pr', ref: 'o/r#1' }], BOT, {}, 3_000)
    store.ownerComment(uid, 'Looks good', { kind: 'owner' }, [], 4_000)
    store.ownerComment(
      uid,
      'From a teammate',
      { kind: 'owner', person: { accountId: 'acct', name: 'Dana' } },
      [],
      5_000
    )
    store.set(uid, { title: 'Wait over' }, BOT, 6_000)
    const timeline = store.timeline(uid)!
    expect(timeline.titleMarks).toEqual([
      { at: 1_000, waiting: false },
      { at: 2_000, waiting: true },
      { at: 6_000, waiting: false }
    ])
    expect(timeline.ownerActs).toEqual([{ at: 4_000, kind: 'commented' }])
    expect(timeline.linked).toEqual([{ link: 'pr:o/r#1', at: 3_000, chatId: 'home' }])
  })

  it('keeps a chat’s name and takes no unknown title over a known one', () => {
    const { store } = planned()
    store.recordChatNames([{ chatId: 'c1', title: 'Orca Engineer', home: false }])
    store.recordChatNames([{ chatId: 'c1', title: null, home: true }])
    expect(store.chatNames(['c1', 'c2'])).toEqual([
      { chatId: 'c1', title: 'Orca Engineer', home: true }
    ])
  })
})
