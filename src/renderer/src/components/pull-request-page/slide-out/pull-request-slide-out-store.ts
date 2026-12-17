import { useSyncExternalStore } from 'react'
import type { AppState } from '@/store/types'
import {
  openPullRequestDeepLink,
  resolvePullRequestDeepLink,
  type PullRequestDeepLinkTarget,
  type PullRequestLinkPreference
} from '@/lib/work-items/github/pull-request-deep-link-open'
import type { PullRequestDeepLink } from '../../../../../shared/github/pull-request-deep-link'

export type PullRequestSlideOut = PullRequestDeepLinkTarget & {
  link: PullRequestDeepLink
  preference: PullRequestLinkPreference
}

// Session-only and outside the app store: nothing persists or replays an open panel.
let current: PullRequestSlideOut | null = null
const listeners = new Set<() => void>()

function publish(next: PullRequestSlideOut | null): void {
  current = next
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function readPullRequestSlideOut(): PullRequestSlideOut | null {
  return current
}

export function usePullRequestSlideOut(): PullRequestSlideOut | null {
  return useSyncExternalStore(subscribe, readPullRequestSlideOut)
}

/** Shows the PR in the slide-out over the current view; false when no known repo can carry it. */
export function openPullRequestSlideOut(
  state: Pick<AppState, 'repos'>,
  link: PullRequestDeepLink,
  preference: PullRequestLinkPreference = {}
): boolean {
  const target = resolvePullRequestDeepLink(state.repos, link, preference)
  if (!target) {
    return false
  }
  publish({ ...target, link, preference })
  return true
}

export function closePullRequestSlideOut(): void {
  if (current) {
    publish(null)
  }
}

/** Swaps the slide-out for the full PR page, resolved again against the repos as they are now. */
export function openPullRequestSlideOutFullPage(
  state: Pick<AppState, 'repos' | 'openTaskPage'>
): boolean {
  const open = current
  if (!open) {
    return false
  }
  publish(null)
  return openPullRequestDeepLink(state, open.link, open.preference)
}
