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
  const reposReady = useAppStore((state) => state.repos.length > 0)
  // The chat's repo and host win ties, as they do when the link is clicked.
  const preferredRepoId = chatRepo?.id
  const preferredHostId = chatRepo ? getRepoExecutionHostId(chatRepo) : undefined
  const preference = useMemo<PullRequestLinkPreference>(
    () => ({ repoId: preferredRepoId, hostId: preferredHostId }),
    [preferredRepoId, preferredHostId]
  )
  const owner = link?.owner
  const repo = link?.repo
  const number = link?.number
  const target = useMemo(
    () => (owner && repo && number ? { owner, repo, number, tab: 'conversation' as const } : null),
    [owner, repo, number]
  )
  // Primitive deps only: a repo list or chat context that merely changes identity must not refetch.
  useEffect(() => {
    if (!target || !visible || !reposReady) {
      return
    }
    return requestPullRequestPagePrefetch(target, { preference })
  }, [target, visible, preference, reposReady])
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
