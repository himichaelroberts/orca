import { createContext, useCallback, useContext } from 'react'
import { useAppStore } from '@/store/index'
import {
  useActiveWorktree,
  useWorktreeById
} from '@/store/workspaces/selection/use-selected-worktree'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { EditorFilesSlice } from '@/store/slices/editor/types/editor-files-slice'

/** A worktree the right-sidebar panels show in place of the active one; the active workspace never changes. */
export type PanelTarget = {
  worktreeId: string
  executionHostId: ExecutionHostId
  /** The workspace whose editor opens this target's files and diffs: the page showing the panel. */
  placementWorkspaceId: string
}

const PanelTargetContext = createContext<PanelTarget | null>(null)

export const PanelTargetProvider = PanelTargetContext.Provider

export function usePanelTarget(): PanelTarget | null {
  return useContext(PanelTargetContext)
}

export function usePanelWorktreeId(): string | null {
  const target = usePanelTarget()
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  return target ? target.worktreeId : activeWorktreeId
}

export function usePanelWorktree(): ReturnType<typeof useActiveWorktree> {
  const target = usePanelTarget()
  const activeWorktree = useActiveWorktree()
  const pinned = useWorktreeById(target?.worktreeId ?? null, target?.executionHostId)
  return target ? pinned : activeWorktree
}

/** The store's openFile, opening a pinned target's files in the page that shows them. */
export function usePanelOpenFile(): EditorFilesSlice['openFile'] {
  const openFile = useAppStore((s) => s.openFile)
  const placementWorkspaceId = usePanelTarget()?.placementWorkspaceId
  return useCallback<EditorFilesSlice['openFile']>(
    (file, options) =>
      openFile(file, placementWorkspaceId ? { ...options, placementWorkspaceId } : options),
    [openFile, placementWorkspaceId]
  )
}
