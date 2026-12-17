// An item's timeline as its host serves it, and the host sleeps its stats leave out.
import type { BotItem, BotItemLinkView } from '../../shared/bots/bot-items'
import type {
  BotItemPrSpan,
  BotItemTimeline,
  BotItemTimelineChat
} from '../../shared/bots/bot-item-timeline'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { subscribeSystemPowerLifecycle } from '../power/system-power-lifecycle'
import type { BotItemsRemote } from './bot-items-ops'
import type { BotItemRecord } from './bot-items-schema'
import type { BotItemTimelineRows } from './bot-item-timeline-tables'
import type { BotItemChatNameRecord } from './bot-item-chat-names'
import { readBotItemChainRuns } from './bot-item-worker-runs'
import { settleOpenBotItemTurns, type BotRunningTurnRead } from './bot-item-bot-turns'

type DispatchLink = Extract<BotItemLinkView, { kind: 'dispatch' }>

/** What a timeline read reaches of the items store. */
export type BotItemTimelineStore = Pick<
  BotItemsRemote,
  'recordWorkerRuns' | 'timeline' | 'recordChatNames' | 'chatNames' | 'closeLostBotTurns'
>

/** How the item's host names a chat now; null once the chat is deleted. */
export type BotItemChatLabel = (chatId: string) => { title: string | null; home: boolean } | null

function warn(error: unknown): void {
  console.warn('[bots] item timeline', error)
}

/** Status moves, ETAs, linked workers' runs (read from orchestration while it still has them, and
 *  kept on the item) with the chats that started them, the bot's own turns that wrote to it, title
 *  and owner history, linked PRs' open lives, and this host's sleeps. Null when the item is gone. */
export async function readBotItemTimeline(
  deps: {
    store: BotItemTimelineStore
    views: (rows: readonly BotItemRecord[]) => Promise<Pick<BotItem, 'links'>[]>
    db: OrchestrationDb
    runningTurn: BotRunningTurnRead
    chatLabel: BotItemChatLabel
    /** When a merged or closed PR ended, as the host's PR cache read it. */
    prEndedAt: (url: string) => number | null
    /** A teammate reads it: the owner's chats go unnamed and the owner's own time unsent. */
    teammate: boolean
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
  // A run kept before its chat was: the bot chat that linked its worker started it.
  const linkedBy = new Map(
    rows.linked.flatMap(({ link, chatId }) =>
      link.startsWith('dispatch:') && chatId
        ? [[link.slice('dispatch:'.length), chatId] as const]
        : []
    )
  )
  const runChat = (run: (typeof rows.runs)[number]) => run.fromChat ?? linkedBy.get(run.ref) ?? null
  const chatIds = [
    ...new Set([
      ...rows.botTurns.map((turn) => turn.chatId),
      ...rows.runs.flatMap((run) => runChat(run) ?? [])
    ])
  ]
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
      settledAt: run.settledAt,
      chatId: runChat(run)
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
    ),
    titleMarks: rows.titleMarks,
    ...(deps.teammate
      ? {}
      : { chats: await chatsOf(deps.store, deps.chatLabel, chatIds), ownerActs: rows.ownerActs }),
    pullRequests: prSpans(view?.links ?? [], rows, deps.prEndedAt)
  }
}

/** Each chat named as its host knows it now (kept for later), or as it was kept once deleted. */
async function chatsOf(
  store: BotItemTimelineStore,
  label: BotItemChatLabel,
  chatIds: readonly string[]
): Promise<BotItemTimelineChat[]> {
  const live: BotItemChatNameRecord[] = []
  const gone: string[] = []
  for (const chatId of chatIds) {
    const now = label(chatId)
    if (now) {
      live.push({ chatId, ...now })
    } else {
      gone.push(chatId)
    }
  }
  await store.recordChatNames(live).catch(warn)
  const kept = new Map(
    (await store.chatNames(gone).catch((): BotItemChatNameRecord[] => [])).map((name) => [
      name.chatId,
      name
    ])
  )
  return [
    ...live.map((chat) => ({
      id: chat.chatId,
      title: chat.title,
      ...(chat.home ? { home: true as const } : {})
    })),
    ...gone.map((chatId) => {
      const name = kept.get(chatId)
      return {
        id: chatId,
        title: name?.title ?? null,
        ...(name?.home ? { home: true as const } : {}),
        gone: true as const
      }
    })
  ]
}

/** Each shown PR's open life: from its link (a worker's PR from the worker's first start) to when
 *  it merged or closed; a server-hosted worker's PR is never read, so it gets none. */
function prSpans(
  links: readonly BotItemLinkView[],
  rows: BotItemTimelineRows,
  endedAt: (url: string) => number | null
): BotItemPrSpan[] {
  const linkedAt = new Map<string, number>()
  for (const { link, at } of rows.linked) {
    linkedAt.set(link, Math.min(at, linkedAt.get(link) ?? at))
  }
  const firstRun = (ref: string) =>
    Math.min(...rows.runs.filter((run) => run.ref === ref).map((run) => run.startedAt), Infinity)
  const spans = new Map<string, BotItemPrSpan>()
  for (const link of links) {
    const pr = link.kind === 'pr' || link.kind === 'dispatch' ? link.pr : null
    if (!pr?.shown) {
      continue
    }
    const from =
      link.kind === 'pr'
        ? linkedAt.get(`pr:${link.ref}`)
        : Math.min(firstRun(link.ref), linkedAt.get(`dispatch:${link.ref}`) ?? Infinity)
    if (from === undefined || !Number.isFinite(from)) {
      continue
    }
    const open = pr.state === 'open' || pr.state === 'draft'
    const to = open ? null : Math.max(from, endedAt(pr.url) ?? from)
    const known = spans.get(pr.ref)
    spans.set(
      pr.ref,
      known
        ? {
            ref: pr.ref,
            from: Math.min(known.from, from),
            to: known.to === null || to === null ? null : Math.max(known.to, to)
          }
        : { ref: pr.ref, from, to }
    )
  }
  return [...spans.values()]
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
