// Activity › Reviews: GitHub review requests as a queue. Requested now, then snoozed, then the last day's
// resolved tail. While coverage is degraded the last good list stays, greyed, under a banner; never "no reviews".
import React, { useCallback, useMemo, useSyncExternalStore } from 'react'
import { ChevronDown, GitPullRequestDraft, RefreshCw, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Toggle, toggleVariants } from '@/components/ui/toggle'
import {
  ACTIVITY_REVIEWS_DRAFT_FILTER_VALUES,
  normalizeActivityReviewsDraftFilter,
  type ActivityReviewsDraftFilter
} from '../../../../../../shared/agent-status/presentation/agents-view-thread-filters'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import {
  markReviewRequest,
  readReviewInboxRefreshing,
  refreshReviewInbox,
  subscribeReviewInboxRefreshing
} from '@/lib/review-inbox/review-inbox-client'
import { matchesReviewCardSearch } from '../activity-inbox-filters'
import { ActivityInboxReviewCard, type ReviewCardActions } from './ActivityInboxReviewCard'
import { ActivityInboxReviewCoverage } from './ActivityInboxReviewCoverage'
import { openReviewCardInOrca, openReviewCardOnGitHub } from './review-inbox-open'
import { groupReviewCards, type ReviewCard } from './review-inbox-presentation'
import type { ReviewInbox } from './use-review-inbox'

const CARD_ACTIONS: ReviewCardActions = {
  onOpenInOrca: openReviewCardInOrca,
  onOpenOnGitHub: openReviewCardOnGitHub,
  onSnooze: (card, until) => markReviewRequest(card.row, { kind: 'snooze', until }),
  onUnsnooze: (card) => markReviewRequest(card.row, { kind: 'unsnooze' }),
  onToggleRead: (card) =>
    markReviewRequest(card.row, { kind: card.view.state === 'seen' ? 'unread' : 'read' })
}

export function GroupHeader({
  title,
  aside,
  children
}: {
  title: string
  aside?: string
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-h-7 items-center gap-2 px-1.5 pt-1.5 pb-1 text-2xs text-muted-foreground">
      <span className="min-w-0 flex-1 truncate font-semibold tracking-wider uppercase">
        {title}
      </span>
      {aside ? <span className="shrink-0 tabular-nums">{aside}</span> : null}
      {children}
    </div>
  )
}

export function ActivityInboxReviews({
  inbox,
  searchQuery,
  unreadsOnly,
  actions = CARD_ACTIONS
}: {
  inbox: ReviewInbox
  searchQuery: string
  unreadsOnly: boolean
  actions?: ReviewCardActions
}): React.JSX.Element {
  const t = useTranslate()
  const refreshing = useSyncExternalStore(subscribeReviewInboxRefreshing, readReviewInboxRefreshing)
  const {
    snapshot,
    cards,
    now,
    litCount,
    hiddenTeamCount,
    hiddenDraftCount,
    showTeamRequests,
    draftFilter
  } = inbox
  const setShowTeamRequests = useAppStore((s) => s.setActivityReviewsShowTeamRequests)
  const setDraftFilter = useAppStore((s) => s.setActivityReviewsDraftFilter)
  const shown = useMemo(
    () =>
      cards.filter(
        (card) => matchesReviewCardSearch(card, searchQuery) && (!unreadsOnly || card.view.lit)
      ),
    [cards, searchQuery, unreadsOnly]
  )
  const groups = useMemo(() => groupReviewCards(shown), [shown])
  const stale = snapshot.coverage.status === 'degraded'
  const retry = useCallback(() => void refreshReviewInbox(), [])
  const renderCards = (list: readonly ReviewCard[]): React.ReactNode =>
    list.map((card) => (
      <li key={`${card.row.account}:${card.row.key}`}>
        <ActivityInboxReviewCard card={card} now={now} stale={stale} actions={actions} />
      </li>
    ))
  const snoozedCount = cards.filter((card) => card.view.state === 'snoozed').length
  const nothing = shown.length === 0
  return (
    <section
      data-review-inbox
      aria-label={t('activityInbox.review.section', 'Reviews')}
      className="flex flex-col"
    >
      <ActivityInboxReviewCoverage
        coverage={snapshot.coverage}
        now={now}
        refreshing={refreshing}
        onRetry={retry}
      />
      <GroupHeader
        title={t('activityInbox.review.requestedNow', 'Reviews · requested now')}
        aside={t('activityInbox.review.headerCounts', '{{unread}} unread · {{snoozed}} snoozed', {
          unread: litCount,
          snoozed: snoozedCount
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
      {/* Filters sit under the header, so a narrow sidebar keeps the title readable. */}
      <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-1.5">
        <Toggle
          variant="chip-filter"
          size="toolbar-compact"
          pressed={showTeamRequests}
          onPressedChange={setShowTeamRequests}
          data-review-team-toggle
          aria-label={t('activityInbox.review.teamToggle', 'Include team requests')}
          title={
            showTeamRequests
              ? t(
                  'activityInbox.review.teamToggleOn',
                  'Showing requests that reach you through a team'
                )
              : t(
                  'activityInbox.review.teamToggleOff',
                  'Direct requests only. {{count}} team requests hidden',
                  { count: hiddenTeamCount }
                )
          }
        >
          <Users className="size-3" />
          <span className="@max-[320px]:sr-only">{t('activityInbox.review.teams', 'Teams')}</span>
          {!showTeamRequests && hiddenTeamCount > 0 ? (
            <span className="tabular-nums text-muted-foreground">{hiddenTeamCount}</span>
          ) : null}
        </Toggle>
        <ReviewDraftFilterMenu filter={draftFilter} onChange={setDraftFilter} />
      </div>
      {nothing ? (
        <p className="px-1.5 py-3 text-xs text-muted-foreground" data-review-empty>
          {stale
            ? null
            : snapshot.coverage.status === 'pending'
              ? t('activityInbox.review.pending', 'Checking GitHub for review requests…')
              : cards.length === 0 && hiddenDraftCount > 0
                ? draftFilter === 'only'
                  ? t('activityInbox.review.noDrafts', 'No review requests on draft PRs.')
                  : t('activityInbox.review.allDrafts', 'Every review request is on a draft PR.')
                : cards.length > 0
                  ? t('activityInbox.review.noMatch', 'No review requests match.')
                  : hiddenTeamCount > 0
                    ? t(
                        'activityInbox.review.noneDirect',
                        'No direct review requests. Turn on Teams to see {{count}} team requests.',
                        { count: hiddenTeamCount }
                      )
                    : t('activityInbox.review.none', 'No review requests right now.')}
        </p>
      ) : null}
      <ul className="flex flex-col gap-1.5">{renderCards(groups.requested)}</ul>
      {groups.snoozed.length > 0 ? (
        <>
          <GroupHeader
            title={t('activityInbox.review.snoozedGroup', 'Snoozed')}
            aside={String(groups.snoozed.length)}
          />
          <ul className="flex flex-col gap-1.5">{renderCards(groups.snoozed)}</ul>
        </>
      ) : null}
      {groups.resolved.length > 0 ? (
        <>
          <GroupHeader
            title={t('activityInbox.review.resolvedGroup', 'Resolved · last 24h')}
            aside={String(groups.resolved.length)}
          />
          <ul className="flex flex-col gap-1.5">{renderCards(groups.resolved)}</ul>
          <p className="px-1.5 pt-1.5 text-2xs text-muted-foreground">
            {t(
              'activityInbox.review.resolvedCaption',
              'Resolved means GitHub no longer lists the request. It doesn’t mean you approved.'
            )}
          </p>
        </>
      ) : null}
    </section>
  )
}

function ReviewDraftFilterMenu({
  filter,
  onChange
}: {
  filter: ActivityReviewsDraftFilter
  onChange: (filter: ActivityReviewsDraftFilter) => void
}): React.JSX.Element {
  const t = useTranslate()
  const labels: Record<ActivityReviewsDraftFilter, string> = {
    all: t('activityInbox.review.draftsAll', 'All'),
    hide: t('activityInbox.review.draftsHide', 'Hide drafts'),
    only: t('activityInbox.review.draftsOnly', 'Drafts only')
  }
  const name = filter === 'all' ? t('activityInbox.review.drafts', 'Drafts') : labels[filter]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-review-drafts-filter={filter}
          // A menu trigger's data-state names open, not on, so pressed rides on data-pressed.
          data-pressed={filter !== 'all'}
          aria-label={t('activityInbox.review.draftsLabel', 'Drafts: {{choice}}', {
            choice: labels[filter]
          })}
          className={toggleVariants({ variant: 'chip-filter', size: 'toolbar-compact' })}
        >
          <GitPullRequestDraft className="size-3" />
          <span>{name}</span>
          <ChevronDown className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-36">
        <DropdownMenuRadioGroup
          value={filter}
          onValueChange={(value) => onChange(normalizeActivityReviewsDraftFilter(value))}
        >
          {ACTIVITY_REVIEWS_DRAFT_FILTER_VALUES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {labels[value]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
