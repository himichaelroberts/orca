// An item's timeline as its host serves it, and the host sleeps its stats leave out.
import type { BotItem, BotItemLinkView } from '../../shared/bots/bot-items'
import type { BotItemTimeline } from '../../shared/bots/bot-item-timeline'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { subscribeSystemPowerLifecycle } from '../power/system-power-lifecycle'
import type { BotItemsRemote } from './bot-items-ops'
import type { BotItemRecord } from './bot-items-schema'
import { readBotItemChainRuns } from './bot-item-worker-runs'
import { settleOpenBotItemTurns, type BotRunningTurnRead } from './bot-item-bot-turns'

type DispatchLink = Extract<BotItemLinkView, { kind: 'dispatch' }>

function warn(error: unknown): void {
  console.warn('[bots] item timeline', error)
}

/** Status moves, ETAs, linked workers' runs (read from orchestration while it still has them, and
 *  kept on the item), the bot's own turns that wrote to it, and this host's sleeps. Null when the
 *  item is gone. */
export async function readBotItemTimeline(
  deps: {
    store: BotItemsRemote
    views: (rows: readonly BotItemRecord[]) => Promise<BotItem[]>
    db: OrchestrationDb
    runningTurn: BotRunningTurnRead
  },
  item: BotItemRecord
): Promise<BotItemTimeline | null> {
  const [view] = await deps.views([item])
  const dispatches = (view?.links ?? []).filter(
    (link): link is DispatchLink => link.kind === 'dispatch'
  )
  const live = dispatches.flatMap((link) => {
    try {
      return readBotItemChainRuns(deps.db, item.uid, link.ref)
    } catch (error) {
      warn(error)
      return []
    }
  })
  await deps.store.recordWorkerRuns(live).catch(warn)
  let rows = await deps.store.timeline(item.uid)
  if (rows && (await settleOpenBotItemTurns(deps.store, deps.runningTurn, rows.botTurns))) {
    rows = await deps.store.timeline(item.uid)
  }
  if (!rows) {
    return null
  }
  const byRef = new Map(dispatches.map((link) => [link.ref, link]))
  const recorded = new Set(rows.runs.map((run) => run.ref))
  return {
    createdAt: rows.createdAt,
    statuses: rows.statuses,
    etas: rows.etas,
    workers: rows.runs.map((run) => ({
      ref: run.ref,
      dispatchId: run.dispatchId,
      agent: byRef.get(run.ref)?.agent ?? null,
      title: byRef.get(run.ref)?.title ?? null,
      startedAt: run.startedAt,
      settledAt: run.settledAt
    })),
    botTurns: rows.botTurns.map((turn) => ({
      chatId: turn.chatId,
      turnId: turn.turnId,
      startedAt: turn.startedAt,
      endedAt: turn.endedAt
    })),
    offline: rows.offline,
    // A worker with no run kept and none readable now ran unseen: agent time is a floor.
    workersIncomplete: dispatches.some(
      (link) => !link.neverStarted && !recorded.has(link.ref) && link.state !== 'working'
    )
  }
}

/** Keeps each sleep of this host once it wakes; returns the unsubscribe. */
export function recordHostSleeps(
  store: () => Promise<BotItemsRemote | null>,
  onError: (error: unknown) => unknown
): () => void {
  let since: number | null = null
  return subscribeSystemPowerLifecycle({
    onSuspend: () => {
      since = Date.now()
    },
    onResume: () => {
      const from = since
      since = null
      if (from !== null) {
        const to = Date.now()
        void store()
          .then((items) => items?.recordOfflineGap(from, to))
          .catch(onError)
      }
    }
  })
}
