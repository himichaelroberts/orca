// One GitHub review request in Activity › Reviews. Every action here is local attention or navigation:
// no button approves, reviews, or touches the request on GitHub. A card leaves only when GitHub drops it.
import React from 'react'
import { ChevronDown, GitPullRequest } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { botItemSnoozeTimeFormat } from '../../../../../../shared/bots/bot-item-snooze'
import {
  myReviewLabel,
  requestedAsLabel,
  reviewCardAt,
  reviewRepoLabel,
  reviewSnoozePresets,
  reviewStateLabel,
  type ReviewCard,
  type ReviewSnoozePreset
} from './review-inbox-presentation'

export type ReviewCardActions = {
  onOpenInOrca: (card: ReviewCard) => void
  onOpenOnGitHub: (card: ReviewCard) => void
  onSnooze: (card: ReviewCard, until: number) => void
  onUnsnooze: (card: ReviewCard) => void
  onToggleRead: (card: ReviewCard) => void
}

const STATE_CHIP: Record<ReviewCard['view']['state'], string> = {
  new: 'border-unread text-unread',
  're-requested': 'border-status-warning-border text-status-warning-text',
  seen: 'border-border text-muted-foreground',
  snoozed: 'border-dashed border-border text-muted-foreground',
  unverifiable: 'border-border text-muted-foreground',
  resolved: 'border-status-success-border text-status-success',
  'pr-closed': 'border-border text-muted-foreground'
}

export function Chip({
  className,
  title,
  children
}: {
  className: string
  title?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <span
      title={title}
      className={cn(
        'shrink-0 rounded-full border px-1.5 text-3xs leading-4 font-semibold',
        className
      )}
    >
      {children}
    </span>
  )
}

export function ActivityInboxReviewCard({
  card,
  now,
  stale = false,
  actions
}: {
  card: ReviewCard
  now: number
  /** Coverage is degraded: drawn greyed, as of the last good check. */
  stale?: boolean
  actions: ReviewCardActions
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const { row, view } = card
  const { github } = row
  const resolved = view.state === 'resolved' || view.state === 'pr-closed'
  // As short as the bot items' snoozes: a time today, a weekday this week.
  const until = row.attention.snoozedUntil
  const snoozeUntil = until
    ? uiDateTimeFormat(botItemSnoozeTimeFormat(until, now), locale).format(new Date(until))
    : ''
  const requester = github.requester ? (
    <>
      <span className="font-medium text-foreground">
        {github.requester.isBot
          ? github.requester.login.replace(/\[bot\]$/, '')
          : github.requester.login}
      </span>
      {github.requester.isBot ? (
        <span className="ml-1 rounded-sm border border-border px-1 text-3xs">
          {t('activityInbox.review.app', 'app')}
        </span>
      ) : null}
    </>
  ) : (
    <span>{t('activityInbox.review.someone', 'Someone')}</span>
  )
  const target = <span className="font-medium text-foreground">{requestedAsLabel(row, t)}</span>
  return (
    <article
      data-review-card={row.key}
      data-review-state={view.state}
      aria-label={`${reviewRepoLabel(row)} ${row.title}`}
      className={cn(
        'rounded-lg border border-border bg-card px-3 py-2.5 text-xs',
        view.lit && view.state === 'new' && 'border-l-[3px] border-l-unread',
        view.lit && view.state === 're-requested' && 'border-l-[3px] border-l-status-warning',
        (resolved || view.state === 'snoozed') && 'opacity-60',
        (stale || view.state === 'unverifiable') && 'opacity-70 grayscale'
      )}
    >
      <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
        <Chip className={STATE_CHIP[view.state]}>{reviewStateLabel(card, t, snoozeUntil)}</Chip>
        {view.draft ? (
          <Chip
            className="border-dotted border-border text-muted-foreground"
            title={t(
              'activityInbox.review.earlyLookHint',
              'A draft PR: the author wants a quick sanity check before asking for approval.'
            )}
          >
            {t('activityInbox.review.earlyLook', 'Early look')}
          </Chip>
        ) : null}
        <span className="min-w-0 truncate">{reviewRepoLabel(row)}</span>
        <span className="ml-auto shrink-0 tabular-nums">
          {formatUiShortTimeAgo(reviewCardAt(row), locale, now)}
        </span>
      </div>
      <div className="mt-1 text-[13px] leading-snug font-semibold text-foreground">{row.title}</div>
      <div className="mt-0.5 text-muted-foreground">
        {resolved
          ? t('activityInbox.review.was', 'Was:')
          : t('activityInbox.review.by', 'Requested by')}{' '}
        {requester} → {target}
      </div>
      <ReviewCardNote card={card} now={now} />
      {resolved ? null : <ReviewCardButtons card={card} now={now} actions={actions} />}
    </article>
  )
}

function ReviewCardNote({
  card,
  now
}: {
  card: ReviewCard
  now: number
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const { row, view } = card
  const review = row.github.myLatestReview
  let note: string | null = null
  if (view.state === 're-requested' && review) {
    note = t(
      'activityInbox.review.noteReRequested',
      '{{review}} {{ago}} ago · requested again since. Your review stays on GitHub.',
      {
        review: myReviewLabel(review.state, t),
        ago: formatUiShortTimeAgo(review.at, locale, now)
      }
    )
  } else if (view.state === 'unverifiable') {
    note = t(
      'activityInbox.review.noteUnverifiable',
      'GitHub refused or can’t find this pull request. Kept until it can be read again.'
    )
  } else if (view.state === 'snoozed') {
    note = t('activityInbox.review.noteSnoozed', 'A re-request wakes it at once.')
  } else if (view.state === 'resolved' && row.github.resolvedReason === 'reviewed' && review) {
    note = myReviewLabel(review.state, t)
  }
  return note ? <div className="mt-1 text-muted-foreground">{note}</div> : null
}

function ReviewCardButtons({
  card,
  now,
  actions
}: {
  card: ReviewCard
  now: number
  actions: ReviewCardActions
}): React.JSX.Element {
  const t = useTranslate()
  const { view } = card
  const presetLabel = (preset: ReviewSnoozePreset): string =>
    preset.id === 'hour'
      ? t('activityInbox.review.snoozeHour', 'For 1 hour')
      : preset.id === 'tomorrow'
        ? t('activityInbox.review.snoozeTomorrow', 'Until tomorrow, 9:00')
        : t('activityInbox.review.snoozeNextWeek', 'Until next week')
  if (view.state === 'unverifiable') {
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => actions.onOpenOnGitHub(card)}
        >
          {t('activityInbox.review.openOnGitHub', 'Open on GitHub')}
        </Button>
      </div>
    )
  }
  if (view.state === 'snoozed') {
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button type="button" variant="outline" size="xs" onClick={() => actions.onUnsnooze(card)}>
          {t('activityInbox.review.unsnooze', 'Unsnooze')}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => actions.onOpenOnGitHub(card)}
        >
          {t('activityInbox.review.openOnGitHub', 'Open on GitHub')}
        </Button>
      </div>
    )
  }
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      <Button type="button" variant="default" size="xs" onClick={() => actions.onOpenInOrca(card)}>
        <GitPullRequest className="size-3" />
        {t('activityInbox.review.openInOrca', 'Open in Orca')}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="xs"
        onClick={() => actions.onOpenOnGitHub(card)}
      >
        {t('activityInbox.review.openOnGitHub', 'Open on GitHub')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="xs">
            {t('activityInbox.review.snooze', 'Snooze')}
            <ChevronDown className="size-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {reviewSnoozePresets(now).map((preset) => (
            <DropdownMenuItem key={preset.id} onSelect={() => actions.onSnooze(card, preset.until)}>
              {presetLabel(preset)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button type="button" variant="ghost" size="xs" onClick={() => actions.onToggleRead(card)}>
        {view.state === 'seen'
          ? t('activityInbox.review.markUnread', 'Mark unread')
          : t('activityInbox.review.markRead', 'Mark read')}
      </Button>
    </div>
  )
}
