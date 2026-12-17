import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ActivityInboxEntry } from './activity-inbox-entries'
import {
  NO_ACTIVITY_INBOX_RANKS,
  orderActivityInboxEntries,
  sameActivityInboxRanks,
  type ActivityInboxRanks
} from './activity-inbox-order'

/** Unread above read, each row keeping its group for the visit: reading one never moves it (see the order).
 *  The groups are React state, moved on only once a render commits, so a render React discards changes none. */
export function useActivityInboxOrdering(entries: readonly ActivityInboxEntry[]): {
  ordered: ActivityInboxEntry[]
  regroup: () => void
} {
  const [committedRanks, setCommittedRanks] = useState<ActivityInboxRanks>(NO_ACTIVITY_INBOX_RANKS)
  // On every entry, filtered or not, so a filter or search never drops a row's group.
  const ordering = useMemo(
    () => orderActivityInboxEntries(committedRanks, entries),
    [committedRanks, entries]
  )
  useEffect(() => {
    // Only a change commits: committing equal ranks would render again for nothing.
    if (!sameActivityInboxRanks(committedRanks, ordering.ranks)) {
      setCommittedRanks(ordering.ranks)
    }
  }, [committedRanks, ordering.ranks])
  const regroup = useCallback(() => setCommittedRanks(NO_ACTIVITY_INBOX_RANKS), [])
  return { ordered: ordering.ordered, regroup }
}
