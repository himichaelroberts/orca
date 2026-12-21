import React, { createElement } from 'react'
import { Puzzle } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { cn } from '@/lib/class-names'
import { usePluginListDerived } from '@/store/plugins/catalog/plugin-contribution-catalog'
import { resolvePluginPanelIcon } from '@/components/right-sidebar/plugin-panels/plugin-panel-activity-items'
import { PluginContributionIcon } from '@/components/plugins/PluginContributionIcon'
import { resolvePluginIconGlyph } from '@/components/plugins/plugin-icon-glyphs'
import { EDGE_SUMMON_TOGGLE_ATTRIBUTE } from '@/components/edge-auto-hide/use-edge-summon'
import {
  APP_RAIL_ICON_SIZE,
  APP_RAIL_ICON_STROKE_WIDTH,
  AppRailButton,
  RailItem
} from './AppRailButton'
import type { AppRailMoreDestination } from './AppRailMoreMenuContent'
import { navigateFromRail } from './app-rail-navigation'
import {
  NO_RAIL_PLUGIN_PANELS,
  collectRailPluginPanels,
  isPluginPanelShownFromRail,
  togglePluginPanelFromRail,
  type RailPluginPanel
} from './app-rail-plugin-panels'

/** Rail buttons enabled plugins asked for; none while the plugin system is off. */
export function useAppRailPluginPanels(): readonly RailPluginPanel[] {
  const enabled = useAppStore((s) => s.settings?.pluginSystemEnabled === true)
  const panels = usePluginListDerived(collectRailPluginPanels)
  return enabled ? panels : NO_RAIL_PLUGIN_PANELS
}

/** The tab key of the plugin panel the right sidebar shows, or null. */
export function useShownRailPluginPanel(panels: readonly RailPluginPanel[]): string | null {
  return useAppStore((s) => {
    const shown = panels.find((panel) => isPluginPanelShownFromRail(s, panel.tabKey))
    return shown?.tabKey ?? null
  })
}

/** Rail icon, then the panel's, then the plugin's image, then `puzzle`. */
export function RailPluginPanelIcon({
  panel,
  size,
  strokeWidth,
  className
}: {
  panel: RailPluginPanel
  size: number
  strokeWidth?: number
  className?: string
}): React.JSX.Element {
  const { icon, iconPath } = panel.icon
  if (iconPath) {
    // Path icons draw their own 2-unit stroke, as in the sidebar's tab.
    return createElement(resolvePluginPanelIcon(undefined, iconPath), { size, className })
  }
  if (icon) {
    return createElement(resolvePluginIconGlyph(icon, Puzzle), {
      size,
      strokeWidth,
      className,
      'aria-hidden': true
    })
  }
  return (
    <PluginContributionIcon
      url={panel.imageUrl}
      fallback={<Puzzle size={size} strokeWidth={strokeWidth} className={className} aria-hidden />}
      className={cn(
        'shrink-0',
        size === APP_RAIL_ICON_SIZE ? 'size-[15px]' : 'size-3.5',
        className
      )}
    />
  )
}

export function AppRailPluginPanelButtons({
  panels,
  shownTabKey,
  tabStopItem
}: {
  panels: readonly RailPluginPanel[]
  shownTabKey: string | null
  tabStopItem: string
}): React.JSX.Element {
  return (
    <>
      {panels.map((panel) => (
        <RailItem key={panel.tabKey} tooltip={panel.title}>
          <AppRailButton
            itemId={panel.tabKey}
            icon={
              <RailPluginPanelIcon
                panel={panel}
                size={APP_RAIL_ICON_SIZE}
                strokeWidth={APP_RAIL_ICON_STROKE_WIDTH}
              />
            }
            label={panel.title}
            pressed={shownTabKey === panel.tabKey}
            tabStop={tabStopItem === panel.tabKey}
            // Why: a click here must not count as outside the floating sidebar, or its own toggle reopens it.
            {...{ [EDGE_SUMMON_TOGGLE_ATTRIBUTE]: '' }}
            onClick={() =>
              navigateFromRail(() => togglePluginPanelFromRail(useAppStore, panel.tabKey))
            }
          />
        </RailItem>
      ))}
    </>
  )
}

/** Folded rail buttons as More rows. */
export function railPluginPanelMoreRows(
  panels: readonly RailPluginPanel[]
): AppRailMoreDestination[] {
  return panels.map((panel) => ({
    id: panel.tabKey,
    label: panel.title,
    icon: <RailPluginPanelIcon panel={panel} size={14} />,
    current: false,
    onSelect: () => navigateFromRail(() => togglePluginPanelFromRail(useAppStore, panel.tabKey))
  }))
}
