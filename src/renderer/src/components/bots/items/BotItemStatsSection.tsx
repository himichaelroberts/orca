// An item's Stats: how long it sat in each status, how long its workers ran, In progress time with
// none running, and its ETA's countdown, read from its host's timeline and ticking while it is open.
import { useState } from 'react'
import { Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useNow } from '@/lib/window-activity/use-now'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { getIntlLocale } from '@/i18n/i18n'
import type { BotRef } from '@/lib/bot-hosts'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import {
  botItemStats,
  type BotItemStats,
  type BotItemTimelineSegment
} from '../../../../../shared/bots/bot-item-timeline'
import {
  formatBotItemDuration as dur,
  formatBotItemEta
} from '../../../../../shared/bots/bot-item-eta'
import {
  botItemTimeBreakdown,
  type BotItemTimeBreakdown
} from '../../../../../shared/bots/bot-item-time-breakdown'
import { BotItemStatusIcon } from './BotItemStatusIcon'
import { botItemStatusName } from './bot-item-status-name'
import { useBotItemTimeline } from './use-bot-item-timeline'
import { agentRuns, BOT_TURN_FILL, WORKER_FILL } from './bot-item-stats-runs'
import { BotItemStatsBreakdown } from './BotItemStatsBreakdown'

const OPEN_ORDER = ['working', 'planned', 'needs_you', 'waiting'] as const

// Planned reads as its dashed ring: stripes of the muted foreground.
const PLANNED_FILL = {
  backgroundImage:
    'repeating-linear-gradient(135deg, color-mix(in srgb, var(--muted-foreground) 45%, transparent) 0 2px, color-mix(in srgb, var(--muted-foreground) 18%, transparent) 2px 4px)'
}

function fillClass(status: BotItemTimelineSegment['status']): string {
  switch (status) {
    case 'working':
      return 'bg-agent-working'
    case 'needs_you':
      return 'bg-agent-question'
    case 'waiting':
      return 'bg-muted-foreground/55'
    case 'planned':
      return ''
    case 'closed':
      return 'bg-transparent'
  }
}

const clock = (ms: number): string =>
  new Date(ms).toLocaleTimeString(getIntlLocale(), { hour: 'numeric', minute: '2-digit' })

export function BotItemStatsSection({
  bot,
  item
}: {
  bot: BotRef
  item: BotItem
}): React.JSX.Element | null {
  const timeline = useBotItemTimeline(bot, item)
  const closed = item.status === 'done' || item.status === 'canceled'
  const now = useNow(60_000, !closed && timeline !== null)
  if (!timeline) {
    return null
  }
  const stats = botItemStats(timeline, now)
  return (
    <BotItemStatsView stats={stats} breakdown={botItemTimeBreakdown(timeline, stats)} now={now} />
  )
}

export function BotItemStatsView({
  stats,
  breakdown,
  now,
  detailsOpen = false
}: {
  stats: BotItemStats
  breakdown: BotItemTimeBreakdown
  now: number
  /** For fixtures: start with the details shown. */
  detailsOpen?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [details, setDetails] = useState(detailsOpen)
  const span = Math.max(1, stats.end - stats.start)
  const working = stats.totals.working
  const anyRunning = [...stats.workers, ...stats.botTurns].some((run) => run.running)
  return (
    <section aria-label={t('bots.items.stats.title', 'Stats')}>
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-xs text-muted-foreground">{t('bots.items.stats.title', 'Stats')}</h3>
        <Button
          variant="ghost-muted"
          size="xs"
          className="-mr-1.5 h-5"
          aria-expanded={details}
          onClick={() => setDetails((open) => !open)}
        >
          {details
            ? t('bots.items.stats.hideDetails', 'Hide details')
            : t('bots.items.stats.details', 'Details')}
        </Button>
      </div>
      <dl className="mb-2.5 grid grid-cols-4 gap-2 @max-[380px]:grid-cols-2 @max-[380px]:gap-x-3">
        <Stat
          label={
            stats.closed
              ? t('bots.items.stats.lead', 'Lead time')
              : t('bots.items.stats.openFor', 'Open for')
          }
          value={dur(stats.leadMs)}
        />
        <Stat
          label={t('bots.items.stats.inProgress', 'In progress')}
          value={dur(working?.ms ?? 0)}
          extra={working && working.visits > 1 ? `×${working.visits}` : undefined}
        />
        <Stat
          label={t('bots.items.stats.agents', 'Agents ran')}
          value={`${stats.workersIncomplete ? '≥ ' : ''}${dur(stats.agentMs)}`}
          extra={anyRunning ? t('bots.items.stats.live', 'live') : undefined}
        />
        <Stat
          label={t('bots.items.stats.idle', 'Idle in progress')}
          title={t(
            'bots.items.stats.idleHint',
            'In progress with no linked worker or bot turn running. A bot turn counts once it adds, sets, comments on, links or closes the item.'
          )}
          value={dur(stats.idleMs)}
        />
      </dl>
      <div
        role="img"
        aria-label={t('bots.items.stats.barLabel', 'Time by status')}
        className="flex h-2 overflow-hidden rounded-full bg-muted"
      >
        {stats.segments.map((segment) => (
          <span
            key={`${segment.status}-${segment.from}`}
            title={`${segmentName(segment.status, t)} ${dur(segment.to - segment.from)} · ${clock(segment.from)}–${clock(segment.to)}`}
            className={cn(
              'h-full min-w-0.5 [&+&]:shadow-[inset_1px_0_0_var(--bot-item-surface,var(--sidebar))]',
              fillClass(segment.status),
              segment.status === 'closed' && 'border border-dashed border-border'
            )}
            style={{
              flex: `${segment.to - segment.from} 0 0`,
              ...(segment.status === 'planned' ? PLANNED_FILL : {})
            }}
          />
        ))}
      </div>
      <div aria-hidden className="relative mt-[3px] h-[3px]">
        {agentRuns(stats, t).map((run) => (
          <span
            key={run.key}
            title={`${run.label} ${dur(run.to - run.from)}`}
            className={cn('absolute inset-y-0 min-w-0.5 rounded-sm', run.fill)}
            style={{
              left: `${((run.from - stats.start) / span) * 100}%`,
              width: `${((run.to - run.from) / span) * 100}%`
            }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10.5px] tabular-nums text-muted-foreground">
        <span>{clock(stats.start)}</span>
        <span>{stats.closed ? clock(stats.end) : t('bots.items.stats.now', 'now')}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
        {OPEN_ORDER.map((status) => {
          const total = stats.totals[status]
          return total ? (
            <span key={status} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden
                className={cn('size-2 rounded-[2px]', fillClass(status))}
                style={status === 'planned' ? PLANNED_FILL : undefined}
              />
              {botItemStatusName(status, t)}
              <span className="font-medium tabular-nums">{dur(total.ms)}</span>
            </span>
          ) : null
        })}
        {stats.workers.length > 0 ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden className={cn('h-[3px] w-2 rounded-sm', WORKER_FILL)} />
            {t('bots.items.stats.agentsLegend', 'Agents')}
          </span>
        ) : null}
        {stats.botTurns.length > 0 ? (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden className={cn('h-[3px] w-2 rounded-sm', BOT_TURN_FILL)} />
            {t('bots.items.stats.botLegend', 'Bot')}
          </span>
        ) : null}
      </div>
      <EtaLine stats={stats} now={now} />
      {details ? <BotItemStatsDetails stats={stats} breakdown={breakdown} /> : null}
    </section>
  )
}

function Stat({
  label,
  value,
  extra,
  title
}: {
  label: string
  value: string
  extra?: string
  title?: string
}): React.JSX.Element {
  return (
    <div title={title} className="min-w-0">
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd className="truncate text-[13px] font-medium tabular-nums">
        {value}
        {extra ? (
          <span className="ml-1 text-[11px] font-normal text-muted-foreground">{extra}</span>
        ) : null}
      </dd>
    </div>
  )
}

function segmentName(status: BotItemTimelineSegment['status'], t: Translate): string {
  return status === 'closed' ? t('bots.items.stats.closed', 'Closed') : botItemStatusName(status, t)
}

function EtaLine({ stats, now }: { stats: BotItemStats; now: number }): React.JSX.Element | null {
  const t = useTranslate()
  const eta = stats.eta
  if (!eta) {
    return null
  }
  const over = (ms: number) => (
    <span className="font-medium text-agent-question-text">
      {t('bots.items.stats.overBy', 'Over by {{time}}', { time: dur(ms) })}
    </span>
  )
  let body: React.ReactNode
  if (eta.closed) {
    const past = eta.actualMs - eta.first.highMs
    body = (
      <>
        {t('bots.items.stats.etaTook', 'Estimated {{eta}} · took {{time}} in progress', {
          eta: formatBotItemEta(eta.first),
          time: dur(eta.actualMs)
        })}
        {' · '}
        {past > 0 ? (
          <span className="font-medium text-agent-question-text">+{dur(past)}</span>
        ) : (
          t('bots.items.stats.withinEstimate', 'within estimate')
        )}
      </>
    )
  } else if (eta.paused) {
    body = (
      <>
        <span className="text-muted-foreground">
          {t('bots.items.stats.paused', 'Paused · {{status}}', {
            status: botItemStatusName(stats.status, t)
          })}
        </span>
        {' · '}
        {eta.remainingHighMs < 0
          ? over(-eta.remainingHighMs)
          : t('bots.items.stats.upTo', 'up to {{time}} left', { time: dur(eta.remainingHighMs) })}
      </>
    )
  } else if (eta.remainingHighMs < 0) {
    body = (
      <>
        {over(-eta.remainingHighMs)}
        <span className="text-muted-foreground">
          {' · '}
          {t('bots.items.stats.estimated', 'estimated {{eta}}', {
            eta: formatBotItemEta(eta.current)
          })}
        </span>
      </>
    )
  } else {
    body = (
      <>
        {eta.remainingLowMs > 0
          ? t('bots.items.stats.etaRange', 'ETA {{from}}–{{to}}', {
              from: clock(now + eta.remainingLowMs),
              to: clock(now + eta.remainingHighMs)
            })
          : t('bots.items.stats.etaBy', 'ETA by {{to}}', { to: clock(now + eta.remainingHighMs) })}
        {' · '}
        <span className="font-medium">
          {eta.remainingLowMs > 0
            ? t('bots.items.stats.left', '{{from}}–{{to}} left', {
                from: dur(eta.remainingLowMs),
                to: dur(eta.remainingHighMs)
              })
            : t('bots.items.stats.upTo', 'up to {{time}} left', {
                time: dur(eta.remainingHighMs)
              })}
        </span>
        {eta.revisions > 0 ? (
          <span className="text-muted-foreground">
            {' · '}
            {t('bots.items.stats.revised', 'revised')}
          </span>
        ) : null}
      </>
    )
  }
  return (
    <p className="mt-2.5 flex min-w-0 items-start gap-1.5 text-xs leading-4">
      <Clock aria-hidden className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
      <span className="min-w-0">{body}</span>
    </p>
  )
}

type DetailsProps = { stats: BotItemStats; breakdown: BotItemTimeBreakdown }

function BotItemStatsDetails({ stats, breakdown }: DetailsProps): React.JSX.Element {
  const t = useTranslate()
  const notes = [
    stats.reopened > 0
      ? t('bots.items.stats.reopened', 'Reopened {{count}}×', { count: stats.reopened })
      : null,
    stats.offlineMs > 0
      ? t('bots.items.stats.offline', 'Times leave out {{time}} this computer was asleep.', {
          time: dur(stats.offlineMs)
        })
      : null,
    stats.historyIncomplete
      ? t('bots.items.stats.historyIncomplete', 'Some of its status history is missing.')
      : null,
    stats.workersIncomplete
      ? t(
          'bots.items.stats.workersIncomplete',
          'Some workers’ records are gone, so agent time is at least what shows.'
        )
      : null
  ].filter((note) => note !== null)
  return (
    <div className="mt-2.5">
      <table className="w-full table-fixed border-collapse text-xs">
        <colgroup>
          <col />
          <col className="w-14" />
          <col className="w-10" />
          <col className="w-[76px] @max-[300px]:hidden" />
        </colgroup>
        <thead>
          <tr className="text-[11px] text-muted-foreground">
            <th className="pb-1 text-left font-normal">{t('bots.items.stats.status', 'Status')}</th>
            <th className="pb-1 text-right font-normal">{t('bots.items.stats.time', 'Time')}</th>
            <th className="pb-1 text-right font-normal">
              {t('bots.items.stats.visits', 'Visits')}
            </th>
            <th className="pb-1 text-right font-normal @max-[300px]:hidden">
              {t('bots.items.stats.longest', 'Longest')}
            </th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {(['planned', 'working', 'needs_you', 'waiting'] as const).map((status) => {
            const total = stats.totals[status]
            return total ? (
              <tr key={status} className="border-t border-border/80">
                <td className="py-1">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <BotItemStatusIcon status={status} />
                    <span className="truncate">{botItemStatusName(status, t)}</span>
                  </span>
                </td>
                <td className="py-1 text-right">{dur(total.ms)}</td>
                <td className="py-1 text-right">{total.visits}</td>
                <td className="py-1 text-right @max-[300px]:hidden">{dur(total.longestMs)}</td>
              </tr>
            ) : null
          })}
          {agentRuns(stats, t).map((run) => (
            <tr key={run.key} className="border-t border-border/80 text-muted-foreground">
              <td className="py-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span aria-hidden className={cn('size-2 shrink-0 rounded-[2px]', run.fill)} />
                  <span className="truncate">{run.label}</span>
                </span>
              </td>
              <td className="py-1 text-right">
                {dur(run.to - run.from)}
                {run.running ? '+' : ''}
              </td>
              <td className="py-1 text-right">—</td>
              <td className="py-1 text-right @max-[300px]:hidden">{clock(run.from)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <BotItemStatsBreakdown breakdown={breakdown} />
      {notes.length > 0 ? (
        <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">{notes.join(' ')}</p>
      ) : null}
    </div>
  )
}
