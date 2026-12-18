import React from 'react'
import { GitPullRequest } from 'lucide-react'
import { Toggle } from '@/components/ui/toggle'
import { useTranslate } from '@/i18n/use-translate'

/** The Reviews filter chip, with the count of review requests that need you. */
export function ActivityInboxReviewsChip({
  count,
  active,
  onActiveChange,
  className
}: {
  count: number
  active: boolean
  onActiveChange: (on: boolean) => void
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Toggle
      variant="chip-filter"
      size="toolbar-compact"
      pressed={active}
      onPressedChange={onActiveChange}
      className={className}
      data-review-chip
      aria-label={t('activityInbox.review.chipLabel', 'Reviews, {{count}} need you', { count })}
    >
      <GitPullRequest className="size-3" />
      <span className="@max-[232px]:sr-only">{t('activityInbox.statusReviews', 'Reviews')}</span>
      {count > 0 ? (
        <span className="rounded-full bg-primary px-1 text-3xs leading-3.5 font-semibold text-primary-foreground tabular-nums">
          {count}
        </span>
      ) : null}
    </Toggle>
  )
}
