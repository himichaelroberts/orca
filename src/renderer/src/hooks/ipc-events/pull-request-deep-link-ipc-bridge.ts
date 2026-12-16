import { useAppStore } from '../../store'
import { parsePullRequestDeepLink } from '../../../../shared/github/pull-request-deep-link'
import { getRepoIdFromWorktreeId } from '../../../../shared/worktree/id'
import {
  openPullRequestDeepLink,
  showUnresolvedPullRequestToast
} from '@/lib/work-items/github/pull-request-deep-link-open'

// A paired server's projects arrive after startup; wait this long for them before saying the PR is unknown.
const CATALOG_SETTLE_MS = 8_000

function openOsPullRequestLink(value: string, unsubs: (() => void)[]): void {
  const link = parsePullRequestDeepLink(value)
  if (!link) {
    return
  }
  const preference = () => {
    const { activeWorktreeId } = useAppStore.getState()
    return { repoId: activeWorktreeId ? getRepoIdFromWorktreeId(activeWorktreeId) : null }
  }
  if (openPullRequestDeepLink(useAppStore.getState(), link, preference())) {
    return
  }
  let settled = false
  const finish = (): void => {
    settled = true
    unsubscribe()
    window.clearTimeout(timer)
  }
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (
      !settled &&
      state.repos !== previous.repos &&
      openPullRequestDeepLink(state, link, preference())
    ) {
      finish()
    }
  })
  const timer = window.setTimeout(() => {
    if (!settled) {
      finish()
      showUnresolvedPullRequestToast(link)
    }
  }, CATALOG_SETTLE_MS)
  unsubs.push(() => {
    if (!settled) {
      finish()
    }
  })
}

/** `orca://pull/...` from the OS: main holds it until this window has restored its tabs. */
export function registerPullRequestDeepLinkIpcBridge(unsubs: (() => void)[]): void {
  if (!useAppStore.getState().workspaceSessionReady) {
    const unsubscribe = useAppStore.subscribe((state) => {
      if (state.workspaceSessionReady) {
        unsubscribe()
        registerPullRequestDeepLinkIpcBridge(unsubs)
      }
    })
    unsubs.push(unsubscribe)
    return
  }
  unsubs.push(
    window.api.ui.onOpenPullRequestLink?.((link) => openOsPullRequestLink(link, unsubs)) ??
      (() => {})
  )
  void window.api.ui
    .consumePendingPullRequestLink?.()
    ?.then((link) => {
      if (link) {
        openOsPullRequestLink(link, unsubs)
      }
    })
    .catch(() => {})
}
