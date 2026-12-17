import { describe, expect, it } from 'vitest'
import { botItemStats, type BotItemTimeline, type BotItemTimelineStatus } from './bot-item-timeline'
import { botItemTimeBreakdown, isBotItemTitleWaiting } from './bot-item-time-breakdown'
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

const worker = (from: number, to: number | null, chatId: string | null) => ({
  ref: `ctx_${from}`,
  dispatchId: `ctx_${from}`,
  agent: null,
  title: null,
  startedAt: from * M,
  settledAt: to === null ? null : to * M,
  chatId
})

const turn = (from: number, to: number | null, chatId: string) => ({
  chatId,
  turnId: `t${from}`,
  startedAt: from * M,
  endedAt: to === null ? null : to * M
})

function breakdown(t: BotItemTimeline, now: number) {
  const stats = botItemStats(t, now * M)
  return { stats, breakdown: botItemTimeBreakdown(t, stats) }
}

describe('botItemTimeBreakdown', () => {
  it('gives every open minute exactly one theme, so themes add up to the status totals', () => {
    const { stats, breakdown: b } = breakdown(
      timeline({
        statuses: [
          move(0, null, 'planned'),
          move(10, 'planned', 'working'),
          move(50, 'working', 'needs_you'),
          move(60, 'needs_you', 'waiting'),
          move(70, 'waiting', 'working'),
          move(90, 'working', 'done'),
          move(95, 'done', 'working')
        ],
        workers: [worker(20, 40, 'home')],
        botTurns: [turn(5, 12, 'home'), turn(72, 75, 'side')],
        pullRequests: [{ ref: 'o/r#1', from: 40 * M, to: null }],
        titleMarks: [
          { at: 0, waiting: false },
          { at: 80 * M, waiting: true }
        ],
        offline: [{ from: 30 * M, to: 35 * M }]
      }),
      100
    )
    const themeMs = Object.values(b.themes).reduce((sum, ms) => sum + ms, 0)
    const statusMs = Object.values(stats.totals).reduce((sum, total) => sum + total.ms, 0)
    expect(themeMs).toBe(statusMs)
    expect(b.themeSegments.map((s) => [s.theme, s.from / M, s.to / M])).toEqual([
      ['planning', 0, 10],
      // In progress with a bot turn running, then idle before any worker.
      ['implementing', 10, 12],
      ['planning', 12, 20],
      ['implementing', 20, 40],
      // A PR open with nothing running is review, In progress or Needs you alike.
      ['reviewing', 40, 60],
      ['waiting', 60, 70],
      ['reviewing', 70, 72],
      ['implementing', 72, 75],
      ['reviewing', 75, 80],
      // The 🕒 title marker is waiting whatever the status says.
      ['waiting', 80, 90],
      ['waiting', 95, 100]
    ])
    // Asleep 30–35 counts toward no theme.
    expect(b.themes.implementing).toBe(2 * M + 15 * M + 3 * M)
  })

  it('reads In progress between runs with no PR as implementing, and a Planned run as planning', () => {
    const { breakdown: b } = breakdown(
      timeline({
        statuses: [move(0, null, 'planned'), move(10, 'planned', 'working')],
        botTurns: [turn(2, 6, 'home')],
        workers: [worker(10, 20, 'home')],
        titleMarks: []
      }),
      30
    )
    expect(b.themes).toEqual({ planning: 10 * M, implementing: 20 * M })
  })

  it('counts a chat’s turns and the workers it started once where they overlap, sorted by time', () => {
    const { breakdown: b } = breakdown(
      timeline({
        statuses: [move(0, null, 'working')],
        workers: [worker(10, 40, 'home'), worker(50, null, null)],
        botTurns: [turn(5, 15, 'home'), turn(30, 45, 'home'), turn(0, 3, 'side')],
        chats: [
          { id: 'home', title: 'Home Chat', home: true },
          { id: 'side', title: null, gone: true }
        ]
      }),
      60
    )
    expect(b.chats).toEqual([
      {
        chatId: 'home',
        title: 'Home Chat',
        home: true,
        gone: false,
        ms: 40 * M,
        turns: 2,
        workers: 1,
        running: false
      },
      {
        chatId: null,
        title: null,
        home: false,
        gone: false,
        ms: 10 * M,
        turns: 0,
        workers: 1,
        running: true
      },
      {
        chatId: 'side',
        title: null,
        home: false,
        gone: true,
        ms: 3 * M,
        turns: 1,
        workers: 0,
        running: false
      }
    ])
  })

  it('estimates owner time from writes under 5m apart, padded 1m and kept within the item’s life', () => {
    const at = (m: number) => ({ at: m * M, kind: 'commented' as const })
    const { breakdown: b } = breakdown(
      timeline({
        statuses: [move(0, null, 'working'), move(60, 'working', 'done')],
        ownerActs: [at(0), at(20), at(24), at(28), at(40), at(60)]
      }),
      90
    )
    expect(b.owner?.stretches.map((s) => [s.from / M, s.to / M])).toEqual([
      [0, 1],
      [19, 29],
      [39, 41],
      [59, 60]
    ])
    expect(b.owner).toMatchObject({ ms: 14 * M, actions: 6 })
  })

  it('shows none of it from an older host, which sends turns and workers but no names or history', () => {
    const { breakdown: b } = breakdown(
      timeline({
        statuses: [move(0, null, 'working')],
        workers: [worker(0, 5, null)],
        botTurns: [turn(5, 8, 'home')]
      }),
      10
    )
    expect(b).toEqual({ chats: [], owner: null, themes: {}, themeSegments: [] })
  })
})

describe('isBotItemTitleWaiting', () => {
  it('is the marker at the title’s start only', () => {
    expect(isBotItemTitleWaiting('🕒 Wait on Dana')).toBe(true)
    expect(isBotItemTitleWaiting('  🕒Wait')).toBe(true)
    expect(isBotItemTitleWaiting('Ask Dana 🕒')).toBe(false)
  })
})
