// Worktrees an expanded item's Workspace section shows, so the sidebar row for the same worktree lights up.
import { useEffect, useSyncExternalStore } from 'react'

const shownBy = new Map<string, number>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function change(worktreeId: string, by: number): void {
  const count = (shownBy.get(worktreeId) ?? 0) + by
  if (count > 0) {
    shownBy.set(worktreeId, count)
  } else {
    shownBy.delete(worktreeId)
  }
  listeners.forEach((listener) => listener())
}

/** Marks the worktree as shown by an item for as long as the caller is mounted. */
export function useShowItemWorktree(worktreeId: string | null): void {
  useEffect(() => {
    if (!worktreeId) {
      return
    }
    change(worktreeId, 1)
    return () => change(worktreeId, -1)
  }, [worktreeId])
}

export function useItemShowsWorktree(worktreeId: string | null): boolean {
  return useSyncExternalStore(subscribe, () => (worktreeId ? shownBy.has(worktreeId) : false))
}
