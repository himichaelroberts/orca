/** Derive types, client enums and normalizers from menu-order values so additions cannot drift. */
export const THREAD_READ_FILTER_VALUES = ['all', 'unread'] as const
export const ACTIVITY_GROUP_BY_VALUES = ['none', 'status', 'project', 'worktree', 'agent'] as const
export const ACTIVITY_INBOX_STATUS_FILTER_VALUES = [
  'all',
  'attention',
  'done',
  'failed',
  'reviews',
  'mine'
] as const

/** Activity › Reviews: every request, none on a draft PR, or only those on one. */
export const ACTIVITY_REVIEWS_DRAFT_FILTER_VALUES = ['all', 'hide', 'only'] as const

export type ThreadReadFilter = (typeof THREAD_READ_FILTER_VALUES)[number]
export type ActivityGroupBy = (typeof ACTIVITY_GROUP_BY_VALUES)[number]
export type ActivityInboxStatusFilter = (typeof ACTIVITY_INBOX_STATUS_FILTER_VALUES)[number]
export type ActivityReviewsDraftFilter = (typeof ACTIVITY_REVIEWS_DRAFT_FILTER_VALUES)[number]

export const DEFAULT_AGENTS_READ_FILTER: ThreadReadFilter = 'all'
export const DEFAULT_AGENTS_GROUP_BY: ActivityGroupBy = 'status'
export const DEFAULT_ACTIVITY_INBOX_STATUS_FILTER: ActivityInboxStatusFilter = 'all'
export const DEFAULT_ACTIVITY_REVIEWS_DRAFT_FILTER: ActivityReviewsDraftFilter = 'all'

export function normalizeThreadReadFilter(value: unknown): ThreadReadFilter {
  return isMember(THREAD_READ_FILTER_VALUES, value) ? value : DEFAULT_AGENTS_READ_FILTER
}

export function normalizeActivityGroupBy(value: unknown): ActivityGroupBy {
  return isMember(ACTIVITY_GROUP_BY_VALUES, value) ? value : DEFAULT_AGENTS_GROUP_BY
}

export function normalizeActivityInboxStatusFilter(value: unknown): ActivityInboxStatusFilter {
  return isMember(ACTIVITY_INBOX_STATUS_FILTER_VALUES, value)
    ? value
    : DEFAULT_ACTIVITY_INBOX_STATUS_FILTER
}

export function normalizeActivityReviewsDraftFilter(value: unknown): ActivityReviewsDraftFilter {
  return isMember(ACTIVITY_REVIEWS_DRAFT_FILTER_VALUES, value)
    ? value
    : DEFAULT_ACTIVITY_REVIEWS_DRAFT_FILTER
}

function isMember<T extends string>(catalog: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (catalog as readonly string[]).includes(value)
}
