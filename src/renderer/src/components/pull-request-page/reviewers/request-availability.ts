import type { Translate } from '@/i18n/use-translate'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'

/**
 * Why requests can't be made here, or null. Permission is never read from the PR's merge state:
 * only a refusal GitHub actually returned marks it missing.
 */
export function reviewerRequestUnavailableReason({
  canRequestReview,
  state,
  permissionRefused,
  t
}: {
  canRequestReview: boolean
  state: GitHubWorkItem['state']
  permissionRefused: boolean
  t: Translate
}): string | null {
  if (state === 'merged') {
    return t(
      'auto.components.PullRequestPage.reviewers.unavailableMerged',
      'This pull request is merged, so reviews can no longer be requested.'
    )
  }
  if (state === 'closed') {
    return t(
      'auto.components.PullRequestPage.reviewers.unavailableClosed',
      'This pull request is closed. Reopen it in GitHub to request reviews.'
    )
  }
  if (!canRequestReview) {
    return t(
      'auto.components.PullRequestPage.reviewers.unavailableNoRepo',
      "Orca can't reach this pull request's repository from here, so it can't request reviews."
    )
  }
  if (permissionRefused) {
    return t(
      'auto.components.PullRequestPage.reviewers.unavailablePermission',
      "GitHub refused the request: this account can't request reviews on this repository."
    )
  }
  return null
}
