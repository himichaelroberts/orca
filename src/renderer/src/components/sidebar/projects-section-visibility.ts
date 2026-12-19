import type { AppState } from '@/store/types'
import { selectBotsEnabled } from '@/lib/bots-enabled'

type ProjectsVisibilityState = Pick<
  AppState,
  'settings' | 'orcaProfileAuthStatus' | 'sidebarBody' | 'allProjectsViewOpen'
>

/** Bots heads the workspace list: on, and the list is not showing Activity. */
export function selectSidebarBotsShown(state: ProjectsVisibilityState): boolean {
  return (state.sidebarBody ?? 'workspaces') !== 'agents' && selectBotsEnabled(state)
}

/** Hide Projects is on and takes effect: only while Bots shows, so turning bots off brings Projects back. */
export function selectProjectsHiddenSetting(state: ProjectsVisibilityState): boolean {
  return selectSidebarBotsShown(state) && state.settings?.sidebarProjectsHidden === true
}

/** The sidebar shows every project in place of Bots (opened from the rail's Workspaces or a reveal). */
export function selectAllProjectsView(state: ProjectsVisibilityState): boolean {
  return selectProjectsHiddenSetting(state) && state.allProjectsViewOpen
}

/** The Projects section is out of the sidebar: its rows are mounted but hidden, so its shortcuts must not act. */
export function selectProjectsSectionHidden(state: ProjectsVisibilityState): boolean {
  return selectProjectsHiddenSetting(state) && !state.allProjectsViewOpen
}
