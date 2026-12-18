// An expanded item's first section: whether it has an open PR, and that PR's state, checks and review
// as the item's host last read them. Feedback is not read yet, so no open PR is ever shown as clean.
import { useMemo } from 'react'
import { CircleCheck, CircleDot, CircleX, GitPullRequest } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { getReviewStateIcon } from '@/components/github/review-state-presentation'
import {
  getTaskPageGitHubPRIconTone,
  getTaskPageGitHubWorkItemStateLabel
} from '@/components/task-page/github/listing/task-page-github-work-item-status'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { cn } from '@/lib/class-names'
import {
  botItemPrSummary,
  type BotItemPrEntry
} from '../../../../../shared/bots/bot-item-pr-summary'
import type { BotItemLinkView } from '../../../../../shared/bots/bot-items'
import { useOpenWeb } from './BotItemLinks'

/** PRs listed before "N more": an item rarely links more than one. */
const SHOWN = 3

type ReadEntry = Extract<BotItemPrEntry, { kind: 'read' }>

export function BotItemPrSection({
  links,
  now,
  tabbable
}: {
  links: readonly BotItemLinkView[]
  now: number
  tabbable: boolean
}): React.JSX.Element {
  const tabIndex = tabbable ? undefined : -1
  const t = useTranslate()
  const { entries, open } = useMemo(() => botItemPrSummary(links, now), [links, now])
  const headline = open
    ? open.state === 'draft'
      ? t('bots.items.pr.draft', 'Draft pull request')
      : t('bots.items.pr.open', 'Open pull request')
    : entries.length === 0
      ? t('bots.items.pr.none', 'No pull request linked')
      : entries.some((entry) => entry.kind === 'unavailable')
        ? t('bots.items.pr.unknown', 'Pull request status unavailable')
        : t('bots.items.pr.noneOpen', 'No open pull request')
  const more = entries.length - SHOWN
  return (
    <section className="flex flex-col gap-1">
      <h4 className="text-xs leading-4 font-medium text-muted-foreground">{headline}</h4>
      {entries.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {entries.slice(0, SHOWN).map((entry) => (
            <li key={entry.key}>
              {entry.kind === 'read' ? (
                <ReadPr entry={entry} now={now} tabIndex={tabIndex} />
              ) : (
                <UnavailablePr entry={entry} tabIndex={tabIndex} />
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {more > 0 ? (
        <span className="text-xs text-muted-foreground">
          {t('bots.items.pr.more', '{{count}} more on the item', { count: more })}
        </span>
      ) : null}
    </section>
  )
}

function PrLink({
  url,
  icon,
  label,
  suffix,
  tabIndex
}: {
  tabIndex: number | undefined
  url: string
  icon: React.ReactNode
  label: string
  suffix: string | null
}): React.JSX.Element {
  const openWeb = useOpenWeb()
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-left text-[13px] leading-5 text-foreground hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      onClick={(event) => openWeb(url, event)}
    >
      <span className="flex shrink-0">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
      {suffix ? <span className="shrink-0 text-muted-foreground">{suffix}</span> : null}
    </button>
  )
}

function ReadPr({
  entry,
  now,
  tabIndex
}: {
  entry: ReadEntry
  now: number
  tabIndex: number | undefined
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const ref = `${entry.repo}#${entry.number}`
  const read =
    entry.checkedAt === null
      ? t('bots.items.pr.readUnknown', 'read time unknown')
      : now - entry.checkedAt < 60_000
        ? t('bots.items.pr.readJustNow', 'read just now')
        : t('bots.items.pr.read', 'read {{ago}} ago', {
            ago: formatUiShortTimeAgo(entry.checkedAt, intlLocale, now)
          })
  return (
    <div className="flex min-w-0 flex-col">
      <PrLink
        url={entry.url}
        icon={prStateIcon(entry.state)}
        label={entry.title ?? ref}
        suffix={entry.title ? ref : null}
        tabIndex={tabIndex}
      />
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 pl-5 text-xs leading-4 text-muted-foreground">
        <span>{getTaskPageGitHubWorkItemStateLabel({ type: 'pr', state: entry.state }, t)}</span>
        <Checks checks={entry.checks} />
        {entry.review ? <Dot>{reviewLabel(t, entry.review)}</Dot> : null}
        {entry.feedback === 'not_checked' ? (
          <Dot>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={tabIndex ?? 0}
                  className="underline decoration-dotted underline-offset-2"
                >
                  {t('bots.items.pr.feedbackNotChecked', 'feedback not checked')}
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-64">
                {t(
                  'bots.items.pr.feedbackNotCheckedTip',
                  'Review threads and comments are not read yet, so this pull request is never shown as clean.'
                )}
              </TooltipContent>
            </Tooltip>
          </Dot>
        ) : null}
        <Dot>
          <span className={cn(entry.stale && 'text-status-warning-text')}>
            {entry.stale && entry.checkedAt !== null
              ? t('bots.items.pr.readStale', '{{read}}, stale', { read })
              : read}
          </span>
        </Dot>
      </p>
    </div>
  )
}

function UnavailablePr({
  entry,
  tabIndex
}: {
  entry: Extract<BotItemPrEntry, { kind: 'unavailable' }>
  tabIndex: number | undefined
}): React.JSX.Element {
  const t = useTranslate()
  const icon = <GitPullRequest className="size-3.5 text-muted-foreground" />
  return (
    <div className="flex min-w-0 flex-col">
      {entry.reason === 'not_read' && entry.url ? (
        <PrLink url={entry.url} icon={icon} label={entry.label} suffix={null} tabIndex={tabIndex} />
      ) : (
        <span className="flex items-center gap-1.5 text-[13px] leading-5 text-foreground">
          {icon}
          {entry.reason === 'not_read'
            ? entry.label
            : t('bots.items.pr.serverTitle', 'Pull request on a server')}
        </span>
      )}
      <p className="pl-5 text-xs leading-4 text-muted-foreground">
        {entry.reason === 'not_read'
          ? t('bots.items.pr.notRead', 'Unavailable: not read yet')
          : t('bots.items.pr.server', 'Unavailable: server-hosted work is not read here')}
      </p>
    </div>
  )
}

function prStateIcon(state: ReadEntry['state']): React.JSX.Element {
  const Icon = getReviewStateIcon(state) ?? GitPullRequest
  return <Icon className={cn('size-3.5', getTaskPageGitHubPRIconTone({ type: 'pr', state }))} />
}

function Dot({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <>
      <span aria-hidden>·</span>
      {children}
    </>
  )
}

function Checks({ checks }: { checks: ReadEntry['checks'] }): React.JSX.Element | null {
  const t = useTranslate()
  if (checks === null) {
    return null
  }
  const [Icon, tone, label] =
    checks === 'passing'
      ? [CircleCheck, 'text-status-success', t('bots.items.pr.checksPassing', 'checks passing')]
      : checks === 'failing'
        ? [CircleX, 'text-destructive', t('bots.items.pr.checksFailing', 'checks failing')]
        : [
            CircleDot,
            'text-status-warning-text',
            t('bots.items.pr.checksPending', 'checks pending')
          ]
  return (
    <Dot>
      <span className="inline-flex items-center gap-1">
        <Icon aria-hidden className={cn('size-3', tone)} />
        {label}
      </span>
    </Dot>
  )
}

function reviewLabel(t: Translate, review: NonNullable<ReadEntry['review']>): string {
  return review === 'approved'
    ? t('bots.items.pr.approved', 'approved')
    : review === 'changes_requested'
      ? t('bots.items.pr.changesRequested', 'changes requested')
      : t('bots.items.pr.reviewRequired', 'review required')
}
