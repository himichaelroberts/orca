import type {
  PluginHostListEntry,
  PluginHostPanelRail
} from '../../../../shared/plugins/plugin-list-entry'
import type { AppState } from '@/store/types'
import { isLivePlugin } from '@/store/plugins/catalog/plugin-contribution-catalog'
import {
  canRevealRightSidebar,
  canShowRightSidebarForView
} from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import { selectWorktreeCreationSurfaceShown } from '@/lib/workspace/creation/worktree-creation-surface'
import { returnToTerminalView, type RailNavigationStore } from './app-rail-navigation'

/** A rail button an enabled plugin asked for; its item id is the panel's tab key. */
export type RailPluginPanel = {
  tabKey: `plugin:${string}`
  pluginKey: string
  title: string
  /** The rail's own icon, else the panel's, as a built-in name or a path icon. */
  icon: Pick<PluginHostPanelRail, 'icon' | 'iconPath'>
  /** The plugin's image icon, drawn when neither the rail nor the panel names one. */
  imageUrl?: string
}

export const NO_RAIL_PLUGIN_PANELS: readonly RailPluginPanel[] = []

function ownIcon(
  icon: Pick<PluginHostPanelRail, 'icon' | 'iconPath'>
): Pick<PluginHostPanelRail, 'icon' | 'iconPath'> | null {
  if (icon.iconPath) {
    return { iconPath: icon.iconPath }
  }
  return icon.icon ? { icon: icon.icon } : null
}

/** Rail buttons of enabled plugins, in plugin-list order. Stable for `usePluginListDerived`. */
export function collectRailPluginPanels(
  plugins: readonly PluginHostListEntry[]
): readonly RailPluginPanel[] {
  const entries = plugins.filter(isLivePlugin).flatMap((plugin) =>
    plugin.panels.flatMap((panel): RailPluginPanel[] => {
      if (!panel.rail) {
        return []
      }
      const imageUrl = plugin.images?.icon?.url
      return [
        {
          tabKey: panel.tabKey,
          pluginKey: plugin.pluginKey,
          title: panel.rail.title,
          icon: ownIcon(panel.rail) ?? ownIcon(panel) ?? {},
          ...(imageUrl ? { imageUrl } : {})
        }
      ]
    })
  )
  return entries.length > 0 ? entries : NO_RAIL_PLUGIN_PANELS
}

type SidebarView = Pick<
  AppState,
  'activeView' | 'rightSidebarOpen' | 'rightSidebarTab' | 'rightSidebarEffectiveTab'
>

/** The right sidebar is on screen showing this panel. Floating, `rightSidebarOpen` mirrors the peek. */
export function isPluginPanelShownFromRail(state: SidebarView, tabKey: string): boolean {
  return (
    canShowRightSidebarForView(state.activeView) &&
    state.rightSidebarOpen &&
    (state.rightSidebarEffectiveTab ?? state.rightSidebarTab) === tabKey
  )
}

/**
 * A rail click: closes the sidebar while it shows this panel, else opens it on the panel, leaving a page that has no
 * right sidebar for the workspace first. Auto-hide floats the sidebar in, the same as the edge does.
 */
export function togglePluginPanelFromRail(
  store: RailNavigationStore,
  tabKey: `plugin:${string}`
): void {
  const state = store.getState()
  if (isPluginPanelShownFromRail(state, tabKey)) {
    state.setRightSidebarOpen(false)
    return
  }
  returnToTerminalView(store)
  const next = store.getState()
  if (
    !canRevealRightSidebar({
      activeView: next.activeView,
      creationLayoutActive: selectWorktreeCreationSurfaceShown(next)
    })
  ) {
    return
  }
  next.setRightSidebarTab(tabKey)
  next.setRightSidebarOpen(true)
}
