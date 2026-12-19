import { useAppStore } from '@/store'
import { activateWorktreeFromSidebar } from '@/lib/workspace/activation/sidebar-worktree-activation'
import type { Bot } from '../../../../../shared/bot-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { WorktreeOpenInPlace } from '@/components/sidebar/workspace-card/controller/worktree-open-in-place'
import { openBotFromSidebar } from '../BotRow'
import { isBotProjectTab, type BotProjectTab } from './bot-project-tab'
import type { BotProjectTarget } from '@/store/slices/right-sidebar/right-sidebar-state'

type Origin = BotProjectTarget['origin']

function showRoot(rootKey: string | null, tab: BotProjectTab | null, origin: Origin): void {
  const state = useAppStore.getState()
  const home = state.activeWorktreeId
  if (!home) {
    return
  }
  state.setBotProjectTarget(rootKey ? { homeWorktreeId: home, rootKey, origin } : null)
  state.setRightSidebarOpen(true)
  const current = state.rightSidebarEffectiveTab ?? state.rightSidebarTab
  if (tab || !isBotProjectTab(current)) {
    state.setRightSidebarTab(tab ?? 'explorer')
  }
}

/** Shows a root in the bot's Project tab, opening the bot's page first; the main view never becomes a
 *  worktree's terminal. A null root is the bot's home. */
export function openBotProjectRoot(
  bot: Bot,
  rootKey: string | null,
  tab: BotProjectTab | null = null,
  origin?: Origin
): void {
  if (useAppStore.getState().activeWorktreeId === folderWorkspaceKey(bot.folderWorkspaceId)) {
    showRoot(rootKey, tab, origin)
    return
  }
  openBotFromSidebar(bot, () => showRoot(rootKey, tab, origin))
}

/** A bot's worker lines: a click shows the worker in the Project tab; Open terminal opens it. */
export function botWorktreeOpenInPlace(bot: Bot): WorktreeOpenInPlace {
  return {
    open: (worktree: Worktree) => openBotProjectRoot(bot, `worker:${worktree.id}`),
    openTerminal: (worktree: Worktree) =>
      void activateWorktreeFromSidebar(worktree.id, worktree.hostId)
  }
}
