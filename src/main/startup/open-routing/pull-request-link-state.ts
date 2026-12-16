import {
  formatPullRequestDeepLink,
  parsePullRequestDeepLink
} from '../../../shared/github/pull-request-deep-link'
import { PendingDeepLinkState } from './skill-share-deep-link-state'

/** The first `orca://pull/...` argument, canonical; null when argv holds none. */
export function pullRequestLinkFromArguments(argv: readonly string[]): string | null {
  for (const value of argv) {
    const link = parsePullRequestDeepLink(value)
    if (link) {
      return formatPullRequestDeepLink(link)
    }
  }
  return null
}

export class PullRequestLinkState extends PendingDeepLinkState {
  constructor(now?: () => number) {
    super(pullRequestLinkFromArguments, now)
  }
}
