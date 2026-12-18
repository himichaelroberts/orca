// One open PR the account authored, in Activity › My PRs. Navigation only: nothing here writes to GitHub.
import React from 'react'
import { CircleCheck, CircleDashed, CircleX, GitPullRequest, LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { AuthoredPrRow } from '../../../../../../shared/github/review-inbox/review-inbox-types'
import { Chip } from '../reviews/ActivityInboxReviewCard'
import { myPrChecksLabel, myPrRepoLabel, myPrReviewLabel } from './my-prs-presentation'

export type MyPrCardActions = {
  onOpenInOrca: (row: AuthoredPrRow) => void
  onOpenOnGitHub: (row: AuthoredPrRow) => void
}

const CHECKS: Record<
  AuthoredPrRow['checks'],
  { Icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  passing: { Icon: CircleCheck, className: 'text-status-success' },
  failing: { Icon: CircleX, className: 'text-destructive' },
  pending: { Icon: LoaderCircle, className: 'text-status-warning-text' },
  none: { Icon: CircleDashed, className: 'text-muted-foreground' }
}

const REVIEW: Record<AuthoredPrRow['review'], string> = {
  approved: 'text-status-success',
  'changes-requested': 'text-destructive',
  'review-required': 'text-muted-foreground',
  none: 'text-muted-foreground'
}

export function ActivityInboxMyPrCard({
  row,
  now,
  stale = false,
  actions
}: {
  row: AuthoredPrRow
  now: number
  /** Coverage is degraded: drawn greyed, as of the last good check. */
  stale?: boolean
  actions: MyPrCardActions
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const checks = CHECKS[row.checks]
  const unverifiable = row.unverifiable === true
  return (
    <article
      data-my-pr-card={row.key}
      data-my-pr-checks={row.checks}
      data-my-pr-review={row.review}
      aria-label={`${myPrRepoLabel(row)} ${row.title}`}
      className={cn(
        'rounded-lg border border-border bg-card px-3 py-2.5 text-xs',
        (stale || unverifiable) && 'opacity-70 grayscale'
      )}
    >
      <div className="flex min-w-0 items-center gap-2 text-muted-foreground">
        {unverifiable ? (
          <Chip className="border-border text-muted-foreground">
            {t('activityInbox.review.stateUnverifiable', 'Can’t verify')}
          </Chip>
        ) : row.isDraft ? (
          <Chip className="border-dotted border-border text-muted-foreground">
            {t('activityInbox.review.draft', 'Draft')}
          </Chip>
        ) : (
          <Chip className="border-status-success-border text-status-success">
            {t('activityInbox.myPrs.open', 'Open')}
          </Chip>
        )}
        <span className="min-w-0 truncate">{myPrRepoLabel(row)}</span>
        <span className="ml-auto shrink-0 tabular-nums">
          {formatUiShortTimeAgo(row.updatedAt, locale, now)}
        </span>
      </div>
      <div className="mt-1 text-[13px] leading-snug font-semibold text-foreground">{row.title}</div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-muted-foreground">
        <span className={cn('inline-flex items-center gap-1', checks.className)}>
          <checks.Icon className="size-3" aria-hidden />
          {myPrChecksLabel(row, t)}
        </span>
        <span aria-hidden>·</span>
        <span className={REVIEW[row.review]}>{myPrReviewLabel(row, t)}</span>
      </div>
      {unverifiable ? (
        <div className="mt-1 text-muted-foreground">
          {t(
            'activityInbox.review.noteUnverifiable',
            'GitHub refused or can’t find this pull request. Kept until it can be read again.'
          )}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {unverifiable ? null : (
          <Button
            type="button"
            variant="default"
            size="xs"
            onClick={() => actions.onOpenInOrca(row)}
          >
            <GitPullRequest className="size-3" />
            {t('activityInbox.review.openInOrca', 'Open in Orca')}
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => actions.onOpenOnGitHub(row)}
        >
          {t('activityInbox.review.openOnGitHub', 'Open on GitHub')}
        </Button>
      </div>
    </article>
  )
}
