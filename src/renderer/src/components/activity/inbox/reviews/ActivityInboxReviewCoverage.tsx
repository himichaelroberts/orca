// Says when the review list may be out of date. Never shown as "all clear": the last good list stays below.
import React from 'react'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { ReviewCoverage } from '../../../../../../shared/github/review-inbox/review-inbox-types'

export function ActivityInboxReviewCoverage({
  coverage,
  now,
  refreshing,
  onRetry,
  scope = 'reviews'
}: {
  coverage: ReviewCoverage
  now: number
  refreshing: boolean
  onRetry: () => void
  /** Which list the banner sits over; My PRs reads in the same poll. */
  scope?: 'reviews' | 'my-prs'
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  if (coverage.status !== 'degraded') {
    return null
  }
  const reason = (() => {
    switch (coverage.reason) {
      case 'gh-auth-missing':
        return t(
          'activityInbox.review.coverageAuth',
          'gh isn’t logged in to github.com. Run `gh auth login`.'
        )
      case 'scope-missing-read-org':
        return t(
          'activityInbox.review.coverageReadOrg',
          'Your gh token lacks read:org, so team requests may be missing. Run `gh auth refresh -s read:org`.'
        )
      case 'rate-limited':
        return t('activityInbox.review.coverageRateLimited', 'GitHub is rate limiting requests.')
      case 'network':
        return t('activityInbox.review.coverageNetwork', 'GitHub couldn’t be reached.')
      case 'partial':
        return t('activityInbox.review.coveragePartial', 'Some pull requests couldn’t be read.')
      case 'search-error':
        return t('activityInbox.review.coverageSearch', 'GitHub search failed.')
    }
  })()
  const paused = coverage.reason !== 'partial' && coverage.reason !== 'scope-missing-read-org'
  const since =
    coverage.lastGoodAt !== null
      ? t('activityInbox.review.coverageLastGood', 'Showing the list from {{ago}} ago.', {
          ago: formatUiShortTimeAgo(coverage.lastGoodAt, locale, now)
        })
      : null
  return (
    <div
      role="status"
      data-review-coverage={coverage.reason}
      data-coverage-scope={scope}
      className="mx-1.5 mb-1.5 flex items-start gap-2 rounded-md border border-status-warning-border bg-status-warning-background px-2.5 py-2 text-xs text-status-warning-foreground"
    >
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <span className="font-medium">
          {scope === 'my-prs'
            ? paused
              ? t('activityInbox.myPrs.coveragePaused', 'My PRs paused:')
              : t('activityInbox.myPrs.coverageDegraded', 'My PRs may be incomplete:')
            : paused
              ? t('activityInbox.review.coveragePaused', 'Review coverage paused:')
              : t('activityInbox.review.coverageDegraded', 'Review coverage degraded:')}
        </span>{' '}
        {reason} {paused ? since : null}
      </div>
      <Button
        type="button"
        variant="warning-link"
        size="xs"
        disabled={refreshing}
        onClick={onRetry}
      >
        <RefreshCw
          className={refreshing ? 'size-3 animate-spin motion-reduce:animate-none' : 'size-3'}
        />
        {t('activityInbox.review.retry', 'Retry')}
      </Button>
    </div>
  )
}
