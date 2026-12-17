import { pullRequestDeepLinkFromGitHubUrl } from '../../../shared/github/pull-request-deep-link'
import {
  parseReviewRequestKey,
  reviewRequestKey,
  type ReviewRequestKey
} from '../../../shared/github/review-inbox/review-inbox-types'

/** The PR a GitHub trigger event is about, from its URL or an `owner/repo#n` subject; else none. */
export function reviewKeyOfTriggerEvent(event: {
  url?: string
  subject?: string
}): ReviewRequestKey | undefined {
  const link = event.url ? pullRequestDeepLinkFromGitHubUrl(event.url) : null
  if (link) {
    return reviewRequestKey(link.owner, link.repo, link.number)
  }
  const parsed = event.subject ? parseReviewRequestKey(event.subject) : null
  return parsed ? reviewRequestKey(parsed.owner, parsed.repo, parsed.number) : undefined
}
