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
import { parseReviewRequestKey } from '../../../../../../shared/github/review-inbox/review-inbox-types'
import type { ReviewCard } from './review-inbox-presentation'

function markRead(card: ReviewCard): void {
  if (card.view.lit) {
    markReviewRequest(card.row, { kind: 'read' })
  }
}

/** The PR page in this window; with no project for its repo, the toast offers GitHub instead (A5). */
export function openReviewCardInOrca(card: ReviewCard): void {
  const pr = parseReviewRequestKey(card.row.key)
  if (!pr) {
    return
  }
  markRead(card)
  const link = { ...pr, tab: 'conversation' as const }
  const state = useAppStore.getState()
  const repoId = state.activeWorktreeId ? getRepoIdFromWorktreeId(state.activeWorktreeId) : null
  if (!openPullRequestDeepLink(state, link, { repoId })) {
    showUnresolvedPullRequestToast(link)
  }
}

/** Built from the PR's key, never the stored URL, so only a github.com pull request page opens. */
export function openReviewCardOnGitHub(card: ReviewCard): void {
  const pr = parseReviewRequestKey(card.row.key)
  if (!pr) {
    return
  }
  markRead(card)
  void openAppHttpLink(pullRequestDeepLinkGitHubUrl({ ...pr, tab: 'conversation' }))
}
