import { useMemo } from 'react'
import { useAppStore } from '@/store'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import type { Bot } from '../../../../../shared/bot-types'
import { isBotHome } from '../../../../../shared/bots/bot-homes'
import {
  resolveBotProjectRoots,
  type BotProjectRoot
} from '../../../../../shared/bots/bot-project-roots'
import { useBotHomeWorkers } from '../use-bot-sidebar-arrangement'

/** Home, the bound and linked projects' main checkouts, and the reader's own live workers. */
export function useBotProjectRoots(
  bot: Bot,
  homeWorktreeId: string,
  /** A pinned worker the list doesn't hold, such as a worker's own child worktree. */
  pinnedRootKey: string | null = null
): BotProjectRoot[] {
  const folderWorkspaces = useAppStore(selectFolderWorkspaces)
  const home = useMemo(
    () => folderWorkspaces.find((workspace) => isBotHome(workspace, bot)) ?? null,
    [folderWorkspaces, bot]
  )
  const homes = useMemo(() => (home ? [{ home, bot }] : []), [home, bot])
  const workers = useBotHomeWorkers(homes)[0]?.workers
  const projects = useAppStore((s) => s.projects)
  const projectHostSetups = useAppStore((s) => s.projectHostSetups)
  const repos = useAppStore((s) => s.repos)
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  return useMemo(() => {
    const listed = workers ?? []
    const pinnedId = pinnedRootKey?.startsWith('worker:') ? pinnedRootKey.slice(7) : null
    const pinned =
      pinnedId && !listed.some((worker) => worker.id === pinnedId)
        ? Object.values(worktreesByRepo)
            .flat()
            .find((worktree) => worktree?.id === pinnedId)
        : undefined
    return resolveBotProjectRoots({
      bot,
      homeWorktreeId,
      projects,
      projectHostSetups,
      repos,
      worktreesByRepo,
      workers: pinned ? [...listed, pinned] : listed
    })
  }, [
    bot,
    homeWorktreeId,
    projects,
    projectHostSetups,
    repos,
    worktreesByRepo,
    workers,
    pinnedRootKey
  ])
}
