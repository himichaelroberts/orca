// A review request as one row of the flat inbox; Activity › Reviews shows the full card.
import React from 'react'
import { GitPullRequest } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { formatAbsoluteDate } from '../../threads/activity-thread-presentation'
import { ActivityInboxRow } from '../ActivityInboxRow'
import { useActivityInboxRowControls } from '../ActivityInboxRowControls'
import type { ActivityInboxEntry } from '../activity-inbox-entries'
import { openReviewCardInOrca } from './review-inbox-open'
import {
  requestedAsLabel,
  reviewCardAt,
  reviewRepoLabel,
  reviewStateLabel
} from './review-inbox-presentation'

export function ReviewEntryRow({
  entry,
  isFirst,
  selected,
  onOpened
}: {
  entry: Extract<ActivityInboxEntry, { kind: 'review' }>
  isFirst?: boolean
  selected: boolean
  onOpened: (entry: ActivityInboxEntry) => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const controls = useActivityInboxRowControls(entry)
  const { card } = entry
  const { row } = card
  const snoozeUntil = row.attention.snoozedUntil
    ? formatAbsoluteDate(row.attention.snoozedUntil, locale)
    : ''
  const who = t('activityInbox.review.rowContext', '{{state}} · {{requester}} → {{target}}', {
    state: reviewStateLabel(card, t, snoozeUntil),
    requester: row.github.requester?.login ?? t('activityInbox.review.someone', 'Someone'),
    target: requestedAsLabel(row, t)
  })
  return (
    <ActivityInboxRow
      rowKey={entry.key}
      isFirst={isFirst}
      {...controls}
      avatar={<GitPullRequest className="size-3.5 text-muted-foreground" />}
      title={reviewRepoLabel(row)}
      timestamp={reviewCardAt(row)}
      line={row.title}
      contextIcon={<GitPullRequest className="size-3" aria-hidden />}
      context={who}
      badge={card.view.draft ? t('activityInbox.review.earlyLook', 'Early look') : undefined}
      selected={selected}
      onOpen={() => {
        onOpened(entry)
        if (!entry.gone) {
          openReviewCardInOrca(card)
        }
      }}
    />
  )
}
