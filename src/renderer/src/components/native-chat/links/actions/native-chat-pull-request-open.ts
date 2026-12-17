import type { HttpLinkAction } from '@/lib/browser/navigation/http-link-destinations'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import {
  openPullRequestDeepLink,
  showUnresolvedPullRequestToast,
  type PullRequestLinkPreference
} from '@/lib/work-items/github/pull-request-deep-link-open'
import { openPullRequestSlideOut } from '@/components/pull-request-page/slide-out/pull-request-slide-out-store'
import { useAppStore } from '@/store/index'
import type { PullRequestDeepLink } from '../../../../../../shared/github/pull-request-deep-link'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../../../../shared/worktree/id'
import type { NativeChatFileLinkContext } from './native-chat-file-link-context'

type PullRequestOpenContext = Pick<NativeChatFileLinkContext, 'worktreeId' | 'runtimeEnvironmentId'>

function chatPreference(context: PullRequestOpenContext): PullRequestLinkPreference {
  return {
    repoId: getRepoIdFromWorktreeId(context.worktreeId),
    hostId: context.runtimeEnvironmentId
      ? toRuntimeExecutionHostId(context.runtimeEnvironmentId)
      : LOCAL_EXECUTION_HOST_ID
  }
}

/** Shows the PR in a slide-out over the chat, or as the full page when `fullPage`; the chat's own
 *  repo and host win ties. False when no repo can carry it. */
export function openNativeChatPullRequest(
  link: PullRequestDeepLink,
  context: PullRequestOpenContext,
  { fullPage = false }: { fullPage?: boolean } = {}
): boolean {
  const state = useAppStore.getState()
  return fullPage
    ? openPullRequestDeepLink(state, link, chatPreference(context))
    : openPullRequestSlideOut(state, link, chatPreference(context))
}

/** An explicit "Open in Orca": a miss says why and offers GitHub instead. */
export function openNativeChatPullRequestOrExplain(
  link: PullRequestDeepLink,
  context: PullRequestOpenContext
): void {
  if (!openNativeChatPullRequest(link, context)) {
    showUnresolvedPullRequestToast(link)
  }
}

export function nativeChatOpenPullRequestAction(
  link: PullRequestDeepLink,
  context: PullRequestOpenContext,
  t: Translate = translate
): HttpLinkAction {
  return {
    label: t('pullRequestLink.openInOrca', 'Open in Orca'),
    run: () => openNativeChatPullRequestOrExplain(link, context)
  }
}

/** A PR link's menus list "Open in Orca" first among the rows without a click shortcut; the
 *  browser rows and their shortcuts stay as they are. */
export function withOpenPullRequestAction<
  T extends { secondaryActions?: readonly HttpLinkAction[] }
>(actions: T, link: PullRequestDeepLink | null, context: PullRequestOpenContext, t?: Translate): T {
  if (!link) {
    return actions
  }
  return {
    ...actions,
    secondaryActions: [
      nativeChatOpenPullRequestAction(link, context, t),
      ...(actions.secondaryActions ?? [])
    ]
  }
}
