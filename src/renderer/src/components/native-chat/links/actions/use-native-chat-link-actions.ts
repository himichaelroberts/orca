import { useCallback, useState, type RefObject } from 'react'
import {
  closeLinkActionRequest,
  type LinkActionRequest
} from '@/components/link-actions/link-action-request'
import type { CommentMarkdownLinkClickHandler } from '@/components/comment-markdown/comment-markdown-element-renderers'
import { routeNativeChatHref } from '../../../../../../shared/native-chat/file-access/native-chat-href-routing'
import { useAppStore } from '../../../../store/index'
import type { NativeChatFileLinkContext } from './native-chat-file-link-context'
import { resolveNativeChatHttpLinkRouting } from './native-chat-link-target-actions'
import { handleNativeChatWebLink } from './native-chat-web-link-actions'
import { parsePullRequestDeepLink } from '../../../../../../shared/github/pull-request-deep-link'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { getRepoIdFromWorktreeId } from '../../../../../../shared/worktree/id'
import {
  openPullRequestDeepLink,
  showUnresolvedPullRequestToast
} from '@/lib/work-items/github/pull-request-deep-link-open'
import { nativeChatPlainLinkClickBehavior } from './native-chat-link-click-behavior'
import {
  useNativeChatExplicitFileOpener,
  useNativeChatFileLinkClick,
  type NativeChatFileOpener
} from './use-native-chat-file-link-click'

export type NativeChatLinkActions = {
  onLinkClick: CommentMarkdownLinkClickHandler | undefined
  /** Explicit open buttons' file actions, which bypass link-click settings. */
  openFile: NativeChatFileOpener | undefined
  linkActionRequest: LinkActionRequest | null
  /** Shows the popover for a click this hook's own context did not handle. */
  requestLinkActions: (request: LinkActionRequest) => void
  closeLinkActions: (dismissed?: LinkActionRequest) => void
}

/** Match terminal destination popovers: files open in Orca/default app, HTTP(S) links in a browser. */
export function useNativeChatLinkActions(
  context: NativeChatFileLinkContext | null,
  rootRef: RefObject<HTMLElement | null>,
  scope: { sessionId: string | null; isVisible: boolean }
): NativeChatLinkActions {
  const [linkActionRequest, setLinkActionRequest] = useState<LinkActionRequest | null>(null)
  const openFile = useNativeChatExplicitFileOpener(context)
  const scopeKey = JSON.stringify([
    context?.worktreeId,
    context?.runtimeEnvironmentId,
    scope.sessionId
  ])
  const [previousScopeKey, setPreviousScopeKey] = useState(scopeKey)
  if (previousScopeKey !== scopeKey || (!scope.isVisible && linkActionRequest !== null)) {
    setPreviousScopeKey(scopeKey)
    setLinkActionRequest(null)
  }
  const closeLinkActions = useCallback((dismissed?: LinkActionRequest) => {
    setLinkActionRequest((current) => closeLinkActionRequest(current, dismissed))
  }, [])

  const onLinkClick = useNativeChatLinkClick(context, setLinkActionRequest, rootRef)
  return {
    onLinkClick,
    openFile,
    linkActionRequest,
    requestLinkActions: setLinkActionRequest,
    closeLinkActions
  }
}

/** One transcript's link clicks; `request` shows the shared destination popover. A group room
 *  has one popover and a link context per member, so it calls this once per member. */
export function useNativeChatLinkClick(
  context: NativeChatFileLinkContext | null,
  request: (request: LinkActionRequest) => void,
  rootRef: RefObject<HTMLElement | null>
): CommentMarkdownLinkClickHandler | undefined {
  const openFileLink = useNativeChatFileLinkClick(context, request, rootRef)
  const onLinkClick = useCallback<CommentMarkdownLinkClickHandler>(
    (event, href) => {
      if (!context) {
        return
      }
      const pullRequest = href ? parsePullRequestDeepLink(href) : null
      // Orca's own PR rows send this link but keep their github.com href, which a miss falls back to.
      const rowHref = pullRequest ? event.currentTarget.getAttribute('href') : null
      if (pullRequest) {
        // An explicit Orca link: handled here, never handed to the OS, which may route it to another Orca.
        const opened = openPullRequestDeepLink(useAppStore.getState(), pullRequest, {
          repoId: getRepoIdFromWorktreeId(context.worktreeId),
          hostId: context.runtimeEnvironmentId
            ? toRuntimeExecutionHostId(context.runtimeEnvironmentId)
            : LOCAL_EXECUTION_HOST_ID
        })
        if (opened || !rowHref || !/^https?:/i.test(rowHref)) {
          event.preventDefault()
          if (!opened) {
            showUnresolvedPullRequestToast(pullRequest)
          }
          return
        }
      }
      const route = routeNativeChatHref(pullRequest && rowHref ? rowHref : href)
      if (route.kind === 'file') {
        openFileLink?.(event, href)
        return
      }
      if (route.kind !== 'web' || !/^https?:/i.test(route.url)) {
        return
      }
      // Read at click time: settings and workspace ownership must not re-render the transcript.
      const state = useAppStore.getState()
      const plainClickBehavior = nativeChatPlainLinkClickBehavior(state.settings)
      const anchor = event.currentTarget
      handleNativeChatWebLink(event, route.url, {
        worktreeId: context.worktreeId,
        sourceTabId: context.sourceTabId,
        ...resolveNativeChatHttpLinkRouting(state, context.worktreeId, route.url),
        actionsEnabled: plainClickBehavior === 'actions',
        plainClickBehavior,
        restoreFocus: () =>
          (anchor.isConnected ? anchor : rootRef.current)?.focus({ preventScroll: true }),
        request
      })
    },
    [context, openFileLink, request, rootRef]
  )

  return context ? onLinkClick : undefined
}
