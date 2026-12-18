// Pure status and search filters for the Activity inbox toolbar.
import { agentListStatusNeedsYou } from '../../../../../shared/agent-status/presentation/agent-list-status'
import type { ActivityInboxStatusFilter } from '../../../../../shared/agent-status/presentation/agents-view-thread-filters'
import { formatBotItemNumber } from '../../../../../shared/bots/bot-items'
import { activityThreadStatusId } from '../threads/activity-thread-presentation'
import type { ActivityInboxEntry } from './activity-inbox-entries'
import { needsActivityInboxAttention } from './activity-inbox-entry-state'
import { reviewRepoLabel, type ReviewCard } from './reviews/review-inbox-presentation'

export type { ActivityInboxStatusFilter }

export function filterActivityInboxEntries(
  entries: readonly ActivityInboxEntry[],
  {
    unreadsOnly,
    keptWhileUnreadsOnly,
    statusFilter,
    searchQuery
  }: {
    unreadsOnly: boolean
    keptWhileUnreadsOnly: ReadonlySet<string>
    statusFilter: ActivityInboxStatusFilter
    searchQuery: string
  }
): ActivityInboxEntry[] {
  return entries.filter((entry) => {
    if (unreadsOnly && !isListedUnderUnreads(entry, keptWhileUnreadsOnly)) {
      return false
    }
    return (
      matchesActivityInboxStatusFilter(entry, statusFilter) &&
      matchesActivityInboxSearch(entry, searchQuery)
    )
  })
}

export function isListedUnderUnreads(
  entry: ActivityInboxEntry,
  keptWhileUnreadsOnly: ReadonlySet<string>
): boolean {
  return (!entry.gone && needsActivityInboxAttention(entry)) || keptWhileUnreadsOnly.has(entry.key)
}

export function matchesActivityInboxStatusFilter(
  entry: ActivityInboxEntry,
  filter: ActivityInboxStatusFilter
): boolean {
  if (filter === 'all') {
    return true
  }
  if (entry.kind === 'review') {
    return filter === 'reviews' || (filter === 'attention' && !entry.read)
  }
  if (filter === 'reviews' || filter === 'mine') {
    return false
  }
  if (entry.kind === 'access' || entry.kind === 'item') {
    return filter === 'attention'
  }
  const status = activityThreadStatusId(entry.thread)
  switch (filter) {
    case 'attention':
      return entry.todo === true || entry.ask || agentListStatusNeedsYou(status)
    case 'done':
      return !entry.todo && !entry.ask && status === 'done'
    case 'failed':
      return status === 'failed'
  }
}

export function matchesActivityInboxSearch(entry: ActivityInboxEntry, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase()
  if (query.length === 0) {
    return true
  }
  switch (entry.kind) {
    case 'agent': {
      const { thread, bot } = entry
      return includesQuery(query, [
        bot?.name,
        thread.paneTitle,
        thread.tab.title,
        thread.responsePreview,
        thread.currentAgentEntry?.prompt,
        thread.currentAgentEntry?.lastAssistantMessage,
        thread.latestEvent?.entry.prompt,
        thread.latestEvent?.entry.lastAssistantMessage,
        thread.worktree.displayName,
        thread.worktree.branch
      ])
    }
    case 'item': {
      const { bot, item } = entry
      return includesQuery(query, [
        bot.name,
        item.title,
        item.question?.gist,
        item.waitingAsk,
        formatBotItemNumber(item.number)
      ])
    }
    case 'access': {
      const { bot, request } = entry
      return includesQuery(query, [
        bot?.name,
        request.requester.name,
        request.requester.handle,
        request.source
      ])
    }
    case 'review':
      return matchesReviewCardSearch(entry.card, query)
  }
}

/** A review card by its title, repo, number, requester or requested team. */
export function matchesReviewCardSearch(card: ReviewCard, rawQuery: string): boolean {
  const query = rawQuery.trim().toLowerCase()
  if (query.length === 0) {
    return true
  }
  const { row } = card
  return includesQuery(query, [
    row.title,
    row.key,
    reviewRepoLabel(row),
    row.github.requester?.login,
    ...row.github.requestedAs.map((as) => (as.kind === 'team' ? `@${as.org}/${as.slug}` : null))
  ])
}

function includesQuery(query: string, fields: readonly (string | null | undefined)[]): boolean {
  for (const field of fields) {
    if (field && field.toLowerCase().includes(query)) {
      return true
    }
  }
  return false
}
