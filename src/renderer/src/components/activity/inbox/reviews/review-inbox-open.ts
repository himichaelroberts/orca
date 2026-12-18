// Opening a review card: Orca's own PR page through the orca://pull routing, or github.com. Both mark the
// card read in Orca only; neither writes to GitHub.
import { useAppStore } from '@/store'
import { markReviewRequest } from '@/lib/review-inbox/review-inbox-client'
import {
  openPullRequestDeepLink,
  showUnresolvedPullRequestToast
} from '@/lib/work-items/github/pull-request-deep-link-open'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { pullRequestDeepLinkGitHubUrl } from '../../../../../../shared/github/pull-request-deep-link'
import { getRepoIdFromWorktreeId } from '../../../../../../shared/worktree/id'
import {
  parseReviewRequestKey,
  type ReviewRequestKey
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import type { ReviewCard } from './review-inbox-presentation'

function markRead(card: ReviewCard): void {
  if (card.view.lit) {
    markReviewRequest(card.row, { kind: 'read' })
  }
}

/** The PR page in this window; with no project for its repo, the toast offers GitHub instead (A5). */
export function openReviewCardInOrca(card: ReviewCard): void {
  if (parseReviewRequestKey(card.row.key)) {
    markRead(card)
    openPullRequestKeyInOrca(card.row.key)
  }
}

export function openReviewCardOnGitHub(card: ReviewCard): void {
  if (parseReviewRequestKey(card.row.key)) {
    markRead(card)
    openPullRequestKeyOnGitHub(card.row.key)
  }
}

export function openPullRequestKeyInOrca(key: ReviewRequestKey): void {
  const pr = parseReviewRequestKey(key)
  if (!pr) {
    return
  }
  const link = { ...pr, tab: 'conversation' as const }
  const state = useAppStore.getState()
  const repoId = state.activeWorktreeId ? getRepoIdFromWorktreeId(state.activeWorktreeId) : null
  if (!openPullRequestDeepLink(state, link, { repoId })) {
    showUnresolvedPullRequestToast(link)
  }
}

/** Built from the PR's key, never the stored URL, so only a github.com pull request page opens. */
export function openPullRequestKeyOnGitHub(key: ReviewRequestKey): void {
  const pr = parseReviewRequestKey(key)
  if (!pr) {
    return
  }
  void openAppHttpLink(pullRequestDeepLinkGitHubUrl({ ...pr, tab: 'conversation' }))
}
