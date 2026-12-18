// Activity › My PRs: the accounts' open pull requests, newest update first, read in the review inbox's own
// poll. While coverage is degraded the last good list stays, greyed, under a banner; never "no PRs".
import React, { useCallback, useMemo, useSyncExternalStore } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  readReviewInboxRefreshing,
  refreshReviewInbox,
  subscribeReviewInboxRefreshing
} from '@/lib/review-inbox/review-inbox-client'
import { ActivityInboxReviewCoverage } from '../reviews/ActivityInboxReviewCoverage'
import { GroupHeader } from '../reviews/ActivityInboxReviews'
import { openPullRequestKeyInOrca, openPullRequestKeyOnGitHub } from '../reviews/review-inbox-open'
import { ActivityInboxMyPrCard, type MyPrCardActions } from './ActivityInboxMyPrCard'
import { matchesMyPrSearch, type MyPullRequests } from './my-prs-presentation'

const CARD_ACTIONS: MyPrCardActions = {
  onOpenInOrca: (row) => openPullRequestKeyInOrca(row.key),
  onOpenOnGitHub: (row) => openPullRequestKeyOnGitHub(row.key)
}

export function ActivityInboxMyPrs({
  mine,
  now,
  searchQuery,
  actions = CARD_ACTIONS
}: {
  mine: MyPullRequests
  now: number
  searchQuery: string
  actions?: MyPrCardActions
}): React.JSX.Element {
  const t = useTranslate()
  const refreshing = useSyncExternalStore(subscribeReviewInboxRefreshing, readReviewInboxRefreshing)
  const { rows, coverage, attentionCount } = mine
  const shown = useMemo(
    () => rows.filter((row) => matchesMyPrSearch(row, searchQuery)),
    [rows, searchQuery]
  )
  const stale = coverage.status === 'degraded'
  const retry = useCallback(() => void refreshReviewInbox(), [])
  return (
    <section
      data-my-prs
      aria-label={t('activityInbox.statusMine', 'My PRs')}
      className="flex flex-col"
    >
      <ActivityInboxReviewCoverage
        coverage={coverage}
        now={now}
        refreshing={refreshing}
        onRetry={retry}
        scope="my-prs"
      />
      <GroupHeader
        title={t('activityInbox.myPrs.header', 'My PRs · open')}
        aside={t('activityInbox.myPrs.headerCounts', '{{open}} open · {{attention}} need you', {
          open: rows.length,
          attention: attentionCount
        })}
      >
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label={t('activityInbox.review.checkNow', 'Check GitHub now')}
          title={t('activityInbox.review.checkNow', 'Check GitHub now')}
          disabled={refreshing}
          onClick={retry}
        >
          <RefreshCw
            className={refreshing ? 'size-3 animate-spin motion-reduce:animate-none' : 'size-3'}
          />
        </Button>
      </GroupHeader>
      {shown.length === 0 && !stale ? (
        <p className="px-1.5 py-3 text-xs text-muted-foreground" data-my-prs-empty>
          {coverage.status === 'pending'
            ? t('activityInbox.myPrs.pending', 'Checking GitHub for your pull requests…')
            : rows.length > 0
              ? t('activityInbox.myPrs.noMatch', 'No pull requests match.')
              : t('activityInbox.myPrs.none', 'You have no open pull requests.')}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1.5">
        {shown.map((row) => (
          <li key={`${row.account}:${row.key}`}>
            <ActivityInboxMyPrCard row={row} now={now} stale={stale} actions={actions} />
          </li>
        ))}
      </ul>
    </section>
  )
}
