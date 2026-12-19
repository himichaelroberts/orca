import type React from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { setEdgeAutoHide } from '@/components/edge-auto-hide/edge-auto-hide-toggle'
import {
  getAppRailAutoHideEntry,
  getLeftSidebarAutoHideEntry,
  getRightSidebarAutoHideEntry
} from './appearance-edge-auto-hide-search'

/** Auto-hide for the rail and both sidebars; the rail's two need the rail on. */
export function EdgeAutoHideSettings({
  settings,
  forceVisible
}: {
  settings: GlobalSettings
  forceVisible: boolean
}): React.JSX.Element {
  const railOn = settings.experimentalAppRail === true
  const rows = [
    ...(railOn
      ? [
          {
            panel: 'rail' as const,
            entry: getAppRailAutoHideEntry(),
            on: settings.appRailAutoHide
          },
          {
            panel: 'left' as const,
            entry: getLeftSidebarAutoHideEntry(),
            on: settings.leftSidebarAutoHide
          }
        ]
      : []),
    {
      panel: 'right' as const,
      entry: getRightSidebarAutoHideEntry(),
      on: settings.rightSidebarAutoHide
    }
  ]
  return (
    <>
      {rows.map(({ panel, entry, on }) => (
        <SearchableSetting key={panel} {...entry} forceVisible={forceVisible}>
          <SettingsSwitchRow
            label={entry.title}
            description={entry.description}
            checked={on === true}
            onChange={() => setEdgeAutoHide(panel, on !== true, 'settings')}
          />
        </SearchableSetting>
      ))}
    </>
  )
}
