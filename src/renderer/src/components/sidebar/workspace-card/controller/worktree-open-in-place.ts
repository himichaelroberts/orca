import { createContext, useContext } from 'react'
import type { Worktree } from '../../../../../../shared/worktree/types'

/** Rows under a bot: a click shows the worktree in the bot's Project tab, never its terminal, which only
 *  the row menu's Open terminal opens. */
export type WorktreeOpenInPlace = {
  open: (worktree: Worktree) => void
  openTerminal: (worktree: Worktree) => void
}

export const WorktreeOpenInPlaceContext = createContext<WorktreeOpenInPlace | null>(null)

export function useWorktreeOpenInPlace(): WorktreeOpenInPlace | null {
  return useContext(WorktreeOpenInPlaceContext)
}
