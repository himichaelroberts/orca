// Where an item's time went: agent time by the chat it ran in (a worker under the chat that started
// it), the owner's own time estimated from their writes, and each open stretch's theme by rule.
import {
  intersect,
  merged,
  overlap,
  type BotItemStats,
  type BotItemTimeline,
  type Span
} from './bot-item-timeline'

export const BOT_ITEM_THEMES = ['planning', 'implementing', 'reviewing', 'waiting'] as const
export type BotItemTheme = (typeof BOT_ITEM_THEMES)[number]

/** The bot's own marker for an item waiting on someone else, at the start of its title. */
export const BOT_ITEM_WAITING_MARK = '🕒'

export const isBotItemTitleWaiting = (title: string): boolean =>
  title.trimStart().startsWith(BOT_ITEM_WAITING_MARK)

/** Owner writes closer than this are one stretch of their time. */
export const OWNER_STRETCH_GAP_MS = 5 * 60_000
/** Time counted on each side of a stretch: reading before the first write, checking after the last. */
export const OWNER_STRETCH_PAD_MS = 60_000

/** One chat's agent time: its own turns and the workers it started, overlaps counted once. `chatId`
 *  null: workers whose starting chat is unknown. */
export type BotItemChatTime = {
  chatId: string | null
  title: string | null
  home: boolean
  gone: boolean
  ms: number
  turns: number
  workers: number
  running: boolean
}

export type BotItemOwnerTime = { ms: number; actions: number; stretches: Span[] }

export type BotItemThemeSegment = { theme: BotItemTheme; from: number; to: number }

export type BotItemTimeBreakdown = {
  /** Empty from a host that sends no chat names (an older one, or a teammate's read). */
  chats: BotItemChatTime[]
  /** Null from a host that sends no owner writes (an older one, or a teammate's read). */
  owner: BotItemOwnerTime | null
  /** Empty from an older host, which sends no title or PR history to read reviewing or 🕒 from. */
  themes: Partial<Record<BotItemTheme, number>>
  themeSegments: BotItemThemeSegment[]
}

export function botItemTimeBreakdown(
  timeline: BotItemTimeline,
  stats: BotItemStats
): BotItemTimeBreakdown {
  const offline = merged(timeline.offline)
  const active = (span: Span): number =>
    Math.max(0, span.to - span.from - offline.reduce((sum, gap) => sum + overlap(span, gap), 0))
  const life: Span = { from: stats.start, to: stats.end }
  const themeSegments = timeline.titleMarks ? themesOf(timeline, stats, life) : []
  const themes: Partial<Record<BotItemTheme, number>> = {}
  for (const segment of themeSegments) {
    themes[segment.theme] = (themes[segment.theme] ?? 0) + active(segment)
  }
  return {
    chats: timeline.chats ? chatTimes(timeline, stats, active) : [],
    owner: timeline.ownerActs ? ownerTime(timeline.ownerActs, life, active) : null,
    themes,
    themeSegments
  }
}

function chatTimes(
  timeline: BotItemTimeline,
  stats: BotItemStats,
  active: (span: Span) => number
): BotItemChatTime[] {
  const runs = new Map<
    string | null,
    { spans: Span[]; turns: number; workers: number; running: boolean }
  >()
  const entry = (chatId: string | null) => {
    let found = runs.get(chatId)
    if (!found) {
      found = { spans: [], turns: 0, workers: 0, running: false }
      runs.set(chatId, found)
    }
    return found
  }
  for (const turn of stats.botTurns) {
    const chat = entry(turn.chatId)
    chat.spans.push(turn)
    chat.turns += 1
    chat.running ||= turn.running
  }
  for (const worker of stats.workers) {
    const chat = entry(worker.chatId)
    chat.spans.push(worker)
    chat.workers += 1
    chat.running ||= worker.running
  }
  const names = new Map((timeline.chats ?? []).map((chat) => [chat.id, chat]))
  return [...runs.entries()]
    .map(([chatId, chat]) => {
      const name = chatId === null ? undefined : names.get(chatId)
      return {
        chatId,
        title: name?.title ?? null,
        home: name?.home === true,
        gone: name?.gone === true,
        ms: merged(chat.spans).reduce((sum, span) => sum + active(span), 0),
        turns: chat.turns,
        workers: chat.workers,
        running: chat.running
      }
    })
    .toSorted((a, b) => b.ms - a.ms)
}

/** Each run of owner writes less than the gap apart is one stretch, padded on both sides and kept
 *  within the item's life: an estimate, since Orca does not see reading or typing. */
function ownerTime(
  acts: NonNullable<BotItemTimeline['ownerActs']>,
  life: Span,
  active: (span: Span) => number
): BotItemOwnerTime {
  const within = acts.filter((act) => act.at >= life.from && act.at <= life.to)
  const ats = within.map((act) => act.at).toSorted((a, b) => a - b)
  const raw: Span[] = []
  let last: number | null = null
  for (const at of ats) {
    const top = raw.at(-1)
    if (top && last !== null && at - last < OWNER_STRETCH_GAP_MS) {
      top.to = at + OWNER_STRETCH_PAD_MS
    } else {
      raw.push({ from: at - OWNER_STRETCH_PAD_MS, to: at + OWNER_STRETCH_PAD_MS })
    }
    last = at
  }
  const stretches = merged(raw.flatMap((span) => intersect(span, life) ?? []))
  return {
    ms: stretches.reduce((sum, span) => sum + active(span), 0),
    actions: within.length,
    stretches
  }
}

/** Every open stretch gets the first theme whose rule matches:
 *  1. waiting: status Waiting, or the title carries the 🕒 marker;
 *  2. planning: status Planned;
 *  3. implementing: a worker or bot turn runs;
 *  4. reviewing: a linked PR is open and nothing runs;
 *  5. planning: before the first worker started;
 *  6. implementing: the rest (In progress or Needs you between runs, with no PR open). */
function themesOf(
  timeline: BotItemTimeline,
  stats: BotItemStats,
  life: Span
): BotItemThemeSegment[] {
  const open = stats.segments.filter((segment) => segment.status !== 'closed')
  if (open.length === 0) {
    return []
  }
  const ran = merged([...stats.workers, ...stats.botTurns])
  const prs = merged(
    (timeline.pullRequests ?? []).flatMap(
      (pr) => intersect({ from: pr.from, to: pr.to ?? life.to }, life) ?? []
    )
  )
  const marks = (timeline.titleMarks ?? []).toSorted((a, b) => a.at - b.at)
  const firstWorker = Math.min(...stats.workers.map((worker) => worker.from), Infinity)
  const cuts = new Set<number>()
  for (const span of [...open, ...ran, ...prs]) {
    cuts.add(span.from)
    cuts.add(span.to)
  }
  for (const mark of marks) {
    cuts.add(mark.at)
  }
  if (Number.isFinite(firstWorker)) {
    cuts.add(firstWorker)
  }
  const points = [...cuts].toSorted((a, b) => a - b)
  const covers = (spans: readonly Span[], at: number) =>
    spans.some((span) => span.from <= at && at < span.to)
  const out: BotItemThemeSegment[] = []
  for (const segment of open) {
    const inside = points.filter((at) => at > segment.from && at < segment.to)
    const edges = [segment.from, ...inside, segment.to]
    for (let i = 0; i + 1 < edges.length; i += 1) {
      const from = edges[i]!
      const to = edges[i + 1]!
      const marked = marks.findLast((mark) => mark.at <= from)?.waiting === true
      const theme: BotItemTheme =
        segment.status === 'waiting' || marked
          ? 'waiting'
          : segment.status === 'planned'
            ? 'planning'
            : covers(ran, from)
              ? 'implementing'
              : covers(prs, from)
                ? 'reviewing'
                : from < firstWorker
                  ? 'planning'
                  : 'implementing'
      const top = out.at(-1)
      if (top && top.theme === theme && top.to === from) {
        top.to = to
      } else {
        out.push({ theme, from, to })
      }
    }
  }
  return out
}
