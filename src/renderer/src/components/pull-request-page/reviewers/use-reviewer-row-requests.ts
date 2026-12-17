import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { GitHubRequestedReviewer } from '../../../../../shared/github/pull-requests/pull-request-types'
import type { ReviewerRequestOutcome } from './request-actions'
import type { ReviewerRowRequestState } from './reviewer-sections'

type RowState = ReviewerRowRequestState & { errorCode?: string }

/** Per-reviewer request status, kept across the refetch a request triggers and cleared on PR switch. */
export function useReviewerRowRequests(itemKey: string, mountedRef: { current: boolean }) {
  const t = useTranslate()
  const [states, setStates] = useState<Record<string, RowState>>({})
  const [removedReviewers, setRemovedReviewers] = useState<GitHubRequestedReviewer[]>([])
  const [liveMessage, setLiveMessage] = useState('')
  const [stateItemKey, setStateItemKey] = useState(itemKey)
  if (stateItemKey !== itemKey) {
    setStateItemKey(itemKey)
    setStates({})
    setRemovedReviewers([])
    setLiveMessage('')
  }

  const setRowState = (login: string, state: RowState | null): void => {
    setStates((current) => {
      const next = { ...current }
      if (state) {
        next[login.toLowerCase()] = state
      } else {
        delete next[login.toLowerCase()]
      }
      return next
    })
  }

  const requestFromRow = async (
    login: string,
    request: (logins: string[]) => Promise<ReviewerRequestOutcome>
  ): Promise<void> => {
    setRowState(login, { status: 'requesting' })
    setLiveMessage(
      t(
        'auto.components.PullRequestPage.reviewers.requestingFrom',
        'Requesting review from {{login}}',
        { login }
      )
    )
    const outcome = await request([login])
    if (!mountedRef.current) {
      return
    }
    if (outcome.status === 'ok') {
      // Why: the reviewer is pending now and its row shows that; a stored success would go stale.
      setRowState(login, null)
      setLiveMessage(
        t(
          'auto.components.PullRequestPage.reviewers.requestedFrom',
          'Review requested from {{login}}',
          { login }
        )
      )
      return
    }
    if (outcome.status === 'error') {
      setRowState(login, {
        status: 'error',
        message: outcome.message,
        ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {})
      })
      setLiveMessage(outcome.message)
      return
    }
    setRowState(login, null)
    setLiveMessage('')
  }

  const removeFromRow = async (
    reviewer: GitHubRequestedReviewer | undefined,
    remove: (logins: string[]) => Promise<boolean>
  ): Promise<void> => {
    if (!reviewer || !(await remove([reviewer.login])) || !mountedRef.current) {
      return
    }
    const key = reviewer.login.toLowerCase()
    setRowState(reviewer.login, null)
    setRemovedReviewers((current) => [
      ...current.filter((user) => user.login.toLowerCase() !== key),
      reviewer
    ])
  }

  return {
    rowState: (login: string): RowState | undefined => states[login.toLowerCase()],
    permissionRefused: Object.values(states).some(
      (state) =>
        state.status === 'error' && state.errorCode === 'github.pullRequestPermissionDenied'
    ),
    removedReviewers,
    liveMessage,
    requestFromRow,
    removeFromRow
  }
}
