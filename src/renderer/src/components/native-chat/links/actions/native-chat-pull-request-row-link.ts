import type { MouseEvent } from 'react'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { isTerminalLinkActionActivation } from '@/components/terminal-pane/links/gestures/terminal-link-activation'
import {
  formatPullRequestDeepLink,
  pullRequestDeepLinkFromGitHubUrl,
  pullRequestDeepLinkGitHubUrl,
  type PullRequestDeepLinkTab
} from '../../../../../../shared/github/pull-request-deep-link'
import { pullRequestLinkFromHref } from '../../../../../../shared/github/pull-request-chip-link'

/** The orca://pull link a plain click on a github.com PR URL opens; null for modifier clicks and
 *  anything that is not a PR. */
export function pullRequestPlainClickDeepLink(
  event: MouseEvent<HTMLElement>,
  githubUrl: string,
  tab?: PullRequestDeepLinkTab
): string | null {
  const link = isTerminalLinkActionActivation(event)
    ? pullRequestDeepLinkFromGitHubUrl(githubUrl)
    : null
  return link ? formatPullRequestDeepLink(tab ? { ...link, tab } : link) : null
}

/** Orca's own PR rows open the PR page on a plain click; modifier clicks and other hosts keep the web link. */
export function clickNativeChatPullRequestRow(
  event: MouseEvent<HTMLAnchorElement>,
  githubUrl: string,
  onLinkClick: CommentMarkdownLinkClickHandler | undefined,
  tab?: PullRequestDeepLinkTab
): void {
  onLinkClick?.(event, pullRequestPlainClickDeepLink(event, githubUrl, tab) ?? githubUrl)
}

/** A PR chip opens the PR in Orca on a plain click, written as github.com or orca://pull alike; a
 *  modifier or middle click takes its github.com URL through link routing (Shift: the system browser). */
export function nativeChatPullRequestChipLinkClick(
  onLinkClick: CommentMarkdownLinkClickHandler | undefined
): CommentMarkdownLinkClickHandler | undefined {
  if (!onLinkClick) {
    return undefined
  }
  return (event, href) => {
    const link = pullRequestLinkFromHref(href)
    if (!link) {
      onLinkClick(event, href)
      return
    }
    onLinkClick(
      event,
      isTerminalLinkActionActivation(event)
        ? formatPullRequestDeepLink(link)
        : pullRequestDeepLinkGitHubUrl(link)
    )
  }
}
