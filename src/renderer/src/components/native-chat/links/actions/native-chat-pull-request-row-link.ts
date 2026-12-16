import type { MouseEvent } from 'react'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { isTerminalLinkActionActivation } from '@/components/terminal-pane/links/gestures/terminal-link-activation'
import {
  formatPullRequestDeepLink,
  pullRequestDeepLinkFromGitHubUrl,
  type PullRequestDeepLinkTab
} from '../../../../../../shared/github/pull-request-deep-link'

/** Orca's own PR rows open the PR page on a plain click; modifier clicks and other hosts keep the web link. */
export function clickNativeChatPullRequestRow(
  event: MouseEvent<HTMLAnchorElement>,
  githubUrl: string,
  onLinkClick: CommentMarkdownLinkClickHandler | undefined,
  tab?: PullRequestDeepLinkTab
): void {
  if (!onLinkClick) {
    return
  }
  const link = isTerminalLinkActionActivation(event)
    ? pullRequestDeepLinkFromGitHubUrl(githubUrl)
    : null
  onLinkClick(event, link ? formatPullRequestDeepLink(tab ? { ...link, tab } : link) : githubUrl)
}
