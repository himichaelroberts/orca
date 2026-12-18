import { useMemo, useSyncExternalStore } from 'react'
import {
  readReviewInboxSnapshot,
  subscribeReviewInbox
} from '@/lib/review-inbox/review-inbox-client'
import { myPullRequestsOf, type MyPullRequests } from './my-prs-presentation'

/** The accounts' open PRs, from the same host snapshot and read loop as Reviews. */
export function useMyPullRequests(): MyPullRequests {
  const snapshot = useSyncExternalStore(subscribeReviewInbox, readReviewInboxSnapshot)
  return useMemo(() => myPullRequestsOf(snapshot), [snapshot])
}
