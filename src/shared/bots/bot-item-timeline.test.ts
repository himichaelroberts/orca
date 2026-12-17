import { describe, expect, it } from 'vitest'
import { botItemStats, type BotItemTimeline, type BotItemTimelineStatus } from './bot-item-timeline'
import { formatBotItemEta, parseBotItemEta } from './bot-item-eta'
import type { BotItemStatus } from './bot-items'

const M = 60_000
let seq = 0
const move = (
  at: number,
  from: BotItemStatus | null,
  to: BotItemStatus
): BotItemTimelineStatus => ({
  id: `e${++seq}`,
  at: at * M,
  from,
  to
})

function timeline(over: Partial<BotItemTimeline>): BotItemTimeline {
  return {
    createdAt: 0,
    statuses: [],
    etas: [],
    workers: [],
    offline: [],
    workersIncomplete: false,
    ...over
  }
}

const run = (startedAt: number, settledAt: number | null, ref = `dispatch:${startedAt}`) => ({
  ref,
  dispatchId: ref,
  agent: null,
  title: null,
  startedAt: startedAt * M,
  settledAt: settledAt === null ? null : settledAt * M
})

describe('botItemStats', () => {
  it('counts an open item to now and keeps counting as now moves', () => {
    const t = timeline({
      statuses: [move(0, null, 'planned'), move(30, 'planned', 'working')]
    })
    const at60 = botItemStats(t, 60 * M)
    expect(at60.closed).toBe(false)
    expect(at60.leadMs).toBe(60 * M)
    expect(at60.totals.planned).toEqual({ ms: 30 * M, visits: 1, longestMs: 30 * M })
    expect(at60.totals.working?.ms).toBe(30 * M)
    expect(botItemStats(t, 90 * M).totals.working?.ms).toBe(60 * M)
  })

  it('ends lead time at the final close and leaves time closed out of every status', () => {
    const t = timeline({
      statuses: [
        move(0, null, 'working'),
        move(60, 'working', 'done'),
        move(100, 'done', 'working'),
        move(130, 'working', 'done')
      ]
    })
    const stats = botItemStats(t, 999 * M)
    expect(stats.closed).toBe(true)
    expect(stats.reopened).toBe(1)
    expect(stats.leadMs).toBe(130 * M)
    expect(stats.totals.working).toEqual({ ms: 90 * M, visits: 2, longestMs: 60 * M })
    expect(stats.segments.map((s) => s.status)).toEqual(['working', 'closed', 'working'])
  })

  it('does not split a visit on a move to the status it is already in', () => {
    const t = timeline({
      statuses: [
        move(0, null, 'waiting'),
        move(10, 'waiting', 'waiting'),
        move(30, 'waiting', 'done')
      ]
    })
    expect(botItemStats(t, 0).totals.waiting).toEqual({ ms: 30 * M, visits: 1, longestMs: 30 * M })
    expect(botItemStats(t, 0).historyIncomplete).toBe(false)
  })

  it('flags a move whose from is not the status before it', () => {
    const t = timeline({ statuses: [move(0, null, 'planned'), move(10, 'working', 'done')] })
    expect(botItemStats(t, 0).historyIncomplete).toBe(true)
  })

  it('counts parallel workers once and idle as In progress with none running', () => {
    const t = timeline({
      statuses: [move(0, null, 'working'), move(100, 'working', 'done')],
      workers: [run(10, 50), run(30, 70), run(80, 90)]
    })
    const stats = botItemStats(t, 0)
    expect(stats.agentMs).toBe(70 * M)
    expect(stats.idleMs).toBe(30 * M)
  })

  it('counts a bot turn alone as agent time: the item worked only in its own chat', () => {
    // The live case: 3m 14s of the bot's own turn, no worker, 6m in progress.
    const t = timeline({
      statuses: [move(0, null, 'working'), move(6, 'working', 'done')],
      botTurns: [{ chatId: 'home', turnId: 't1', startedAt: 60_000, endedAt: 60_000 + 194_000 }]
    })
    const stats = botItemStats(t, 999 * M)
    expect(stats.agentMs).toBe(194_000)
    expect(stats.idleMs).toBe(6 * M - 194_000)
    expect(stats.botTurns).toEqual([
      { chatId: 'home', turnId: 't1', from: 60_000, to: 254_000, running: false }
    ])
  })

  it('counts time a bot turn and workers overlap once', () => {
    const t = timeline({
      statuses: [move(0, null, 'working'), move(100, 'working', 'done')],
      workers: [run(10, 50), run(80, 90)],
      botTurns: [
        { chatId: 'home', turnId: 't1', startedAt: 0, endedAt: 20 * M },
        { chatId: 'home', turnId: 't2', startedAt: 45 * M, endedAt: 60 * M }
      ]
    })
    const stats = botItemStats(t, 0)
    // [0,50] ∪ [45,60] ∪ [80,90]
    expect(stats.agentMs).toBe(70 * M)
    expect(stats.idleMs).toBe(30 * M)
  })

  it('runs an open bot turn to now, and to the close once closed', () => {
    const turn = { chatId: 'home', turnId: 't1', startedAt: 10 * M, endedAt: null }
    const open = botItemStats(
      timeline({ statuses: [move(0, null, 'working')], botTurns: [turn] }),
      25 * M
    )
    expect(open.botTurns[0]?.running).toBe(true)
    expect(open.agentMs).toBe(15 * M)
    const closed = botItemStats(
      timeline({
        statuses: [move(0, null, 'working'), move(40, 'working', 'done')],
        botTurns: [turn]
      }),
      999 * M
    )
    expect(closed.botTurns[0]?.running).toBe(false)
    expect(closed.agentMs).toBe(30 * M)
  })

  it('ends a worker that never settled at the close, and marks one still running', () => {
    const closed = botItemStats(
      timeline({
        statuses: [move(0, null, 'working'), move(40, 'working', 'done')],
        workers: [run(10, null)]
      }),
      999 * M
    )
    expect(closed.agentMs).toBe(30 * M)
    expect(closed.workers[0]?.running).toBe(false)
    const open = botItemStats(
      timeline({ statuses: [move(0, null, 'working')], workers: [run(10, null)] }),
      40 * M
    )
    expect(open.workers[0]?.running).toBe(true)
    expect(open.agentMs).toBe(30 * M)
  })

  it('takes host offline gaps out of status, agent and idle time, not out of lead time', () => {
    const t = timeline({
      statuses: [move(0, null, 'working'), move(600, 'working', 'done')],
      workers: [run(0, 300)],
      offline: [
        { from: 100 * M, to: 400 * M },
        { from: 350 * M, to: 450 * M }
      ]
    })
    const stats = botItemStats(t, 0)
    expect(stats.leadMs).toBe(600 * M)
    expect(stats.offlineMs).toBe(350 * M)
    expect(stats.totals.working?.ms).toBe(250 * M)
    expect(stats.agentMs).toBe(100 * M)
    expect(stats.idleMs).toBe(150 * M)
  })

  it('pauses the ETA countdown outside In progress and turns it into over by', () => {
    const t = timeline({
      statuses: [
        move(0, null, 'planned'),
        move(10, 'planned', 'working'),
        move(40, 'working', 'needs_you'),
        move(100, 'needs_you', 'working')
      ],
      etas: [{ id: 'e9', at: 10 * M, eta: { lowMs: 30 * M, highMs: 60 * M }, by: 'bot' }]
    })
    const asking = botItemStats({ ...t, statuses: t.statuses.slice(0, 3) }, 90 * M).eta!
    expect(asking.paused).toBe(true)
    expect(asking.elapsedMs).toBe(30 * M)
    expect(asking.remainingHighMs).toBe(30 * M)
    const over = botItemStats(t, 140 * M).eta!
    expect(over.paused).toBe(false)
    expect(over.remainingHighMs).toBe(-10 * M)
  })

  it('counts a revised ETA from its revision and keeps the first for the actual', () => {
    const t = timeline({
      statuses: [move(0, null, 'working'), move(200, 'working', 'done')],
      etas: [
        { id: 'e2', at: 0, eta: { lowMs: 60 * M, highMs: 120 * M }, by: 'bot' },
        { id: 'e5', at: 150 * M, eta: { lowMs: 30 * M, highMs: 60 * M }, by: 'bot' }
      ]
    })
    const eta = botItemStats(t, 0).eta!
    expect(eta.closed).toBe(true)
    expect(eta.revisions).toBe(1)
    expect(eta.first).toEqual({ lowMs: 60 * M, highMs: 120 * M })
    expect(eta.remainingHighMs).toBe(10 * M)
    expect(eta.actualMs).toBe(200 * M)
  })

  it('shows no ETA once it was cleared', () => {
    const t = timeline({
      statuses: [move(0, null, 'working')],
      etas: [
        { id: 'e2', at: 0, eta: { lowMs: M, highMs: 2 * M }, by: 'bot' },
        { id: 'e3', at: 5 * M, eta: null, by: 'owner' }
      ]
    })
    expect(botItemStats(t, 10 * M).eta).toBeNull()
  })
})

describe('parseBotItemEta', () => {
  it('reads ranges, single bounds and clears', () => {
    expect(parseBotItemEta('1h-2h')).toEqual({ lowMs: 60 * M, highMs: 120 * M })
    expect(parseBotItemEta('1-2h')).toEqual({ lowMs: 60 * M, highMs: 120 * M })
    expect(parseBotItemEta('30m – 1h')).toEqual({ lowMs: 30 * M, highMs: 60 * M })
    expect(parseBotItemEta('45m')).toEqual({ lowMs: 45 * M, highMs: 45 * M })
    expect(parseBotItemEta('1.5h')).toEqual({ lowMs: 90 * M, highMs: 90 * M })
    expect(parseBotItemEta('none')).toBeNull()
  })

  it('refuses what is not an ETA', () => {
    for (const text of ['2h-1h', 'soon', '1h-', '0m', '45', '1h-2h-3h', '40d']) {
      expect(parseBotItemEta(text)).toBeUndefined()
    }
  })

  it('formats back the way a bot says it', () => {
    expect(formatBotItemEta({ lowMs: 60 * M, highMs: 120 * M })).toBe('1–2h')
    expect(formatBotItemEta({ lowMs: 30 * M, highMs: 60 * M })).toBe('30m–1h')
    expect(formatBotItemEta({ lowMs: 45 * M, highMs: 45 * M })).toBe('45m')
  })
})
