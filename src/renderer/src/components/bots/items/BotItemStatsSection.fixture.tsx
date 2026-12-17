import { defineFixture } from '../../../component-fixtures/component-fixture'
import { botItemStats, type BotItemTimeline } from '../../../../../shared/bots/bot-item-timeline'
import type { BotItemStatus } from '../../../../../shared/bots/bot-items'
import { BotItemStatsView } from './BotItemStatsSection'

// Invented sample: one item's day, minutes after 9:00.
const BASE = new Date(2026, 11, 16, 9, 0).getTime()
const at = (minute: number): number => BASE + minute * 60_000
const H = 3_600_000
/** The fixture frame's padding, so each fixture's width names the item pane's. */
const FRAME = 32

const moves: [number, BotItemStatus | null, BotItemStatus][] = [
  [12, null, 'planned'],
  [142, 'planned', 'working'],
  [250, 'working', 'needs_you'],
  [292, 'needs_you', 'working'],
  [362, 'working', 'waiting'],
  [444, 'waiting', 'working'],
  [468, 'working', 'done']
]

function timeline(until: number): BotItemTimeline {
  return {
    createdAt: at(12),
    statuses: moves
      .filter(([minute]) => at(minute) <= until)
      .map(([minute, from, to], index) => ({ id: `e${index + 1}`, at: at(minute), from, to })),
    etas: [
      { id: 'e2', at: at(142), eta: { lowMs: H, highMs: 2 * H }, by: 'bot' as const },
      { id: 'e4', at: at(292), eta: { lowMs: H / 2, highMs: H }, by: 'bot' as const }
    ].filter((entry) => entry.at <= until),
    workers: [
      {
        ref: 'ctx_a',
        dispatchId: 'ctx_a',
        agent: 'codex',
        title: 'Outbox writer',
        startedAt: at(143),
        settledAt: at(245)
      },
      {
        ref: 'ctx_b',
        dispatchId: 'ctx_b',
        agent: 'claude',
        title: 'Backfill and tests',
        startedAt: at(301),
        settledAt: at(357)
      }
    ]
      .filter((run) => run.startedAt <= until)
      .map((run) => ({ ...run, settledAt: run.settledAt <= until ? run.settledAt : null })),
    // The bot's own turns: one alongside the first worker, one on its own after Waiting.
    botTurns: [
      { chatId: 'home', turnId: 't1', startedAt: at(139), endedAt: at(150) },
      { chatId: 'home', turnId: 't2', startedAt: at(445), endedAt: at(468) }
    ]
      .filter((turn) => turn.startedAt <= until)
      .map((turn) => ({ ...turn, endedAt: turn.endedAt <= until ? turn.endedAt : null })),
    offline: [],
    workersIncomplete: false
  }
}

function Pane({ until, details }: { until: number; details?: boolean }): React.JSX.Element {
  return (
    // The pane is the container, as in the item view; its 20px gutter sits inside it.
    <div className="@container">
      <div className="bg-sidebar px-5 py-3">
        <BotItemStatsView
          stats={botItemStats(timeline(until), until)}
          now={until}
          detailsOpen={details}
        />
      </div>
    </div>
  )
}

/** In progress with a worker running, inside its revised ETA. */
const open = (pane: number) =>
  defineFixture({ width: pane + FRAME, render: () => <Pane until={at(318)} /> })
/** Waiting on CI and already past its revised ETA: paused, over by 10m. */
const pausedOver = (pane: number) =>
  defineFixture({ width: pane + FRAME, render: () => <Pane until={at(400)} /> })
/** Done, with the breakdown open. */
const done = (pane: number) =>
  defineFixture({ width: pane + FRAME, render: () => <Pane until={at(468)} details /> })

export const open284 = open(284)
export const open360 = open(360)
export const open420 = open(420)
export const pausedOver360 = pausedOver(360)
export const done284 = done(284)
export const done360 = done(360)
export const done420 = done(420)
