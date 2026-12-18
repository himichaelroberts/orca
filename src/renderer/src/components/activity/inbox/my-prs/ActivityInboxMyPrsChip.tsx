import React from 'react'
import { GitPullRequestArrow } from 'lucide-react'
import { Toggle } from '@/components/ui/toggle'
import { useTranslate } from '@/i18n/use-translate'

/** The My PRs filter chip, with the count of your PRs failing checks or with changes requested. */
export function ActivityInboxMyPrsChip({
  count,
  active,
  onActiveChange
}: {
  count: number
  active: boolean
  onActiveChange: (on: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Toggle
      variant="chip-filter"
      size="toolbar-compact"
      pressed={active}
      onPressedChange={onActiveChange}
      // A narrow band keeps the Reviews chip and search; My PRs stays in the status menu.
      className={active ? undefined : '@max-[272px]:hidden'}
      data-my-prs-chip
      aria-label={t('activityInbox.myPrs.chipLabel', 'My PRs, {{count}} need you', { count })}
    >
      <GitPullRequestArrow className="size-3" />
      <span className="@max-[320px]:sr-only">{t('activityInbox.statusMine', 'My PRs')}</span>
      {count > 0 ? (
        <span className="rounded-full bg-primary px-1 text-3xs leading-3.5 font-semibold text-primary-foreground tabular-nums">
          {count}
        </span>
      ) : null}
    </Toggle>
  )
}
