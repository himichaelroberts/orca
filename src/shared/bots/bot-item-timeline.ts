// An item's timeline as its host reads it (status moves and ETAs from the event log, linked workers'
// runs, the owning bot's own turns that wrote to it, and when the host was asleep), and the stats its view shows, computed for a given `now` so
// an open item's numbers tick without another read.
import { isOpenBotItemStatus, type BotItemEventKind, type BotItemStatus } from './bot-items'
import type { BotItemEta } from './bot-item-eta'

/** One status move; the first is the item's making (`from` null). */
export type BotItemTimelineStatus = {
  id: string
  at: number
  from: BotItemStatus | null
  to: BotItemStatus
}

/** An ETA set (or cleared, `eta` null) on the item, by its bot or its owner. */
export type BotItemTimelineEta = {
  id: string
  at: number
  eta: BotItemEta | null
  by: 'bot' | 'owner'
}

/** One run of a linked worker: one step of its follow-up chain. `ref` is the item's link to it. */
export type BotItemWorkerRun = {
  ref: string
  dispatchId: string
  agent: string | null
  title: string | null
  startedAt: number
  /** Null while it runs, or when it was never seen to end. */
  settledAt: number | null
  /** The chat whose worker-start dispatched it, by its root; null when unknown, absent from older hosts. */
  chatId?: string | null
}

/** A turn of one of the bot's own chats that wrote to the item (added, set, commented, linked or
 *  closed it), from the turn's start to its end. */
export type BotItemBotTurn = {
  chatId: string
  turnId: string
  startedAt: number
  /** Null while the turn runs. */
  endedAt: number | null
}

/** A span the host was asleep: nothing ran, so it counts toward no duration. */
export type BotItemOfflineGap = { from: number; to: number }

/** A chat that ran for the item, named as its host knows it now, or as it was kept once it is gone. */
export type BotItemTimelineChat = { id: string; title: string | null; home?: true; gone?: true }

/** The item's title began (or stopped beginning) with the bot's 🕒 waiting-on-someone marker. */
export type BotItemTitleMark = { at: number; waiting: boolean }

/** One of the owner's own writes to the item (a teammate's are theirs, not the owner's). */
export type BotItemOwnerAct = { at: number; kind: BotItemEventKind }

/** A linked PR's open life: from its link (or its worker's start), to when it merged or closed as
 *  the host's PR cache last saw it; `to` null while it is open. */
export type BotItemPrSpan = { ref: string; from: number; to: number | null }

export type BotItemTimeline = {
  createdAt: number
  statuses: BotItemTimelineStatus[]
  etas: BotItemTimelineEta[]
  workers: BotItemWorkerRun[]
  /** Absent from hosts that keep no bot turns: agent time is then workers' alone. */
  botTurns?: BotItemBotTurn[]
  offline: BotItemOfflineGap[]
  /** A linked worker's records are gone and it was never recorded on the item: agent time is a floor. */
  workersIncomplete: boolean
  /** The rest is absent from older hosts: the time breakdown then leaves out what it needs them for. */
  chats?: BotItemTimelineChat[]
  titleMarks?: BotItemTitleMark[]
  /** Absent too when a teammate reads it: the owner's time is not theirs to see. */
  ownerActs?: BotItemOwnerAct[]
  pullRequests?: BotItemPrSpan[]
}

type OpenStatus = 'planned' | 'working' | 'waiting' | 'needs_you'

export type BotItemStatusTotal = { ms: number; visits: number; longestMs: number }

/** A span of the item's life in one status, or closed between a close and a reopen. */
export type BotItemTimelineSegment = { status: OpenStatus | 'closed'; from: number; to: number }

export type BotItemWorkerSpan = {
  ref: string
  dispatchId: string
  agent: string | null
  title: string | null
  chatId: string | null
  from: number
  to: number
  running: boolean
}

export type BotItemBotTurnSpan = {
  chatId: string
  turnId: string
  from: number
  to: number
  running: boolean
}

export type BotItemEtaState = {
  /** The newest estimate, and the first: what calibration compares. */
  current: BotItemEta
  first: BotItemEta
  setAt: number
  revisions: number
  /** In progress time since the newest estimate was set. */
  elapsedMs: number
  remainingLowMs: number
  /** Negative: over by that much. */
  remainingHighMs: number
  /** Open and not In progress: the countdown waits. */
  paused: boolean
  closed: boolean
  /** In progress time since the first estimate: the actual the first one is measured against. */
  actualMs: number
}

export type BotItemStats = {
  status: BotItemStatus
  closed: boolean
  start: number
  end: number
  /** Made to final close (or to now, open), wall clock. */
  leadMs: number
  reopened: number
  totals: Partial<Record<OpenStatus, BotItemStatusTotal>>
  segments: BotItemTimelineSegment[]
  workers: BotItemWorkerSpan[]
  botTurns: BotItemBotTurnSpan[]
  /** The union of linked workers' runs and the bot's own turns: time any of them ran counts once. */
  agentMs: number
  /** In progress with no linked worker or bot turn running. */
  idleMs: number
  offlineMs: number
  /** A move's `from` was not the status before it: some history is missing. */
  historyIncomplete: boolean
  workersIncomplete: boolean
  eta: BotItemEtaState | null
}

export type Span = { from: number; to: number }

export function merged(spans: readonly Span[]): Span[] {
  const out: Span[] = []
  for (const span of [...spans].filter((s) => s.to > s.from).sort((a, b) => a.from - b.from)) {
    const top = out.at(-1)
    if (top && span.from <= top.to) {
      top.to = Math.max(top.to, span.to)
    } else {
      out.push({ ...span })
    }
  }
  return out
}

export function overlap(a: Span, b: Span): number {
  return Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from))
}

export function intersect(a: Span, b: Span): Span | null {
  const from = Math.max(a.from, b.from)
  const to = Math.min(a.to, b.to)
  return to > from ? { from, to } : null
}

const isOpen = (status: BotItemStatus): status is OpenStatus => isOpenBotItemStatus(status)

export function botItemStats(timeline: BotItemTimeline, now: number): BotItemStats {
  const offline = merged(timeline.offline)
  // A span's time with the host asleep taken out.
  const active = (span: Span): number =>
    Math.max(0, span.to - span.from - offline.reduce((sum, gap) => sum + overlap(span, gap), 0))
  const start = timeline.createdAt
  const moves = timeline.statuses
  let historyIncomplete = moves.length === 0 || moves[0]!.from !== null
  let current: { status: BotItemStatus; from: number } = {
    status: moves[0]?.from ?? moves[0]?.to ?? 'planned',
    from: start
  }
  const spans: { status: BotItemStatus; from: number; to: number }[] = []
  let reopened = 0
  for (const move of moves) {
    if (move.from === null) {
      current = { status: move.to, from: Math.min(move.at, current.from) }
      continue
    }
    if (move.from !== current.status) {
      historyIncomplete = true
    }
    if (move.to === current.status) {
      continue
    }
    if (!isOpen(current.status) && isOpen(move.to)) {
      reopened += 1
    }
    spans.push({ status: current.status, from: current.from, to: Math.max(move.at, current.from) })
    current = { status: move.to, from: Math.max(move.at, current.from) }
  }
  const closed = !isOpen(current.status)
  const end = closed ? current.from : Math.max(now, current.from)
  if (!closed) {
    spans.push({ status: current.status, from: current.from, to: end })
  }
  const segments: BotItemTimelineSegment[] = spans
    .filter((span) => span.to > span.from)
    .map((span) => ({
      status: isOpen(span.status) ? span.status : 'closed',
      from: span.from,
      to: span.to
    }))
  const totals: Partial<Record<OpenStatus, BotItemStatusTotal>> = {}
  for (const segment of segments) {
    if (segment.status === 'closed') {
      continue
    }
    const ms = active(segment)
    const total = (totals[segment.status] ??= { ms: 0, visits: 0, longestMs: 0 })
    total.ms += ms
    total.visits += 1
    total.longestMs = Math.max(total.longestMs, ms)
  }
  const life: Span = { from: start, to: end }
  const workers: BotItemWorkerSpan[] = timeline.workers.flatMap((run) => {
    const span = intersect({ from: run.startedAt, to: run.settledAt ?? end }, life)
    return span
      ? [
          {
            ref: run.ref,
            dispatchId: run.dispatchId,
            agent: run.agent,
            title: run.title,
            chatId: run.chatId ?? null,
            ...span,
            running: !closed && run.settledAt === null
          }
        ]
      : []
  })
  const botTurns: BotItemBotTurnSpan[] = (timeline.botTurns ?? []).flatMap((turn) => {
    const span = intersect({ from: turn.startedAt, to: turn.endedAt ?? end }, life)
    return span
      ? [
          {
            chatId: turn.chatId,
            turnId: turn.turnId,
            ...span,
            running: !closed && turn.endedAt === null
          }
        ]
      : []
  })
  const ran = merged([...workers, ...botTurns])
  const agentMs = ran.reduce((sum, span) => sum + active(span), 0)
  const inProgress = segments.filter((segment) => segment.status === 'working')
  // In progress time within a window, asleep time out.
  const workingWithin = (window: Span): number =>
    inProgress.reduce((sum, segment) => {
      const part = intersect(segment, window)
      return sum + (part ? active(part) : 0)
    }, 0)
  const idleMs = inProgress.reduce((sum, segment) => {
    const covered = ran.reduce((acc, span) => {
      const part = intersect(segment, span)
      return acc + (part ? active(part) : 0)
    }, 0)
    return sum + active(segment) - covered
  }, 0)
  const offlineMs = offline.reduce((sum, gap) => sum + overlap(gap, life), 0)
  return {
    status: current.status,
    closed,
    start,
    end,
    leadMs: end - start,
    reopened,
    totals,
    segments,
    workers,
    botTurns,
    agentMs,
    idleMs,
    offlineMs,
    historyIncomplete,
    workersIncomplete: timeline.workersIncomplete,
    eta: etaState(timeline.etas, end, closed, current.status, workingWithin)
  }
}

function etaState(
  etas: readonly BotItemTimelineEta[],
  end: number,
  closed: boolean,
  status: BotItemStatus,
  workingWithin: (window: Span) => number
): BotItemEtaState | null {
  const known = etas.filter((entry) => entry.at <= end)
  const latest = known.at(-1)
  if (!latest?.eta) {
    return null
  }
  // The first estimate of the newest run of estimates: a clear starts over.
  const clearedAt = known.findLastIndex((entry) => entry.eta === null)
  const run = known.slice(clearedAt + 1)
  const first = run[0]!
  const elapsedMs = workingWithin({ from: latest.at, to: end })
  return {
    current: latest.eta,
    first: first.eta!,
    setAt: latest.at,
    revisions: run.length - 1,
    elapsedMs,
    remainingLowMs: latest.eta.lowMs - elapsedMs,
    remainingHighMs: latest.eta.highMs - elapsedMs,
    paused: !closed && status !== 'working',
    closed,
    actualMs: workingWithin({ from: first.at, to: end })
  }
}
