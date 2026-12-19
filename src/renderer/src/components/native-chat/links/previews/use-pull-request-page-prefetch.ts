import { useCallback, useContext, useEffect, useMemo, useRef } from 'react'
import { useAppStore } from '@/store'
import { NativeChatLinkPeekContext } from './native-chat-link-peek-context'
import { getRepoExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { PullRequestDeepLink } from '../../../../../../shared/github/pull-request-deep-link'
import type { PullRequestLinkPreference } from '@/lib/work-items/github/pull-request-deep-link-open'
import { requestPullRequestPagePrefetch } from '@/lib/work-items/github/pr-page-cache/pr-page-prefetch'

/** Prefetches a PR link's page while it is on screen, and first when hovered. */
export function usePullRequestPagePrefetch(
  link: PullRequestDeepLink | null,
  visible: boolean
): { onPointerEnter: () => void; onPointerLeave: () => void } {
  const chatRepo = useContext(NativeChatLinkPeekContext).githubRepo?.repo
  const repos = useAppStore((state) => state.repos)
  // The chat's repo and host win ties, as they do when the link is clicked.
  const preference = useMemo<PullRequestLinkPreference>(
    () => (chatRepo ? { repoId: chatRepo.id, hostId: getRepoExecutionHostId(chatRepo) } : {}),
    [chatRepo]
  )
  const owner = link?.owner
  const repo = link?.repo
  const number = link?.number
  const target = useMemo(
    () => (owner && repo && number ? { owner, repo, number, tab: 'conversation' as const } : null),
    [owner, repo, number]
  )
  useEffect(() => {
    if (!target || !visible || repos.length === 0) {
      return
    }
    return requestPullRequestPagePrefetch(target, { preference })
  }, [target, visible, preference, repos])
  const hover = useRef<(() => void) | null>(null)
  useEffect(() => () => hover.current?.(), [])
  const onPointerEnter = useCallback(() => {
    if (target && !hover.current) {
      hover.current = requestPullRequestPagePrefetch(target, { priority: 'hover', preference })
    }
  }, [target, preference])
  const onPointerLeave = useCallback(() => {
    hover.current?.()
    hover.current = null
  }, [])
  return { onPointerEnter, onPointerLeave }
}
