import type { GlobalSettings } from '../../../shared/settings/global-settings-types'

const EDGE_CHROME_FLAGS = [
  'appRailAutoHide',
  'sidebarProjectsHidden',
  'leftSidebarAutoHide',
  'rightSidebarAutoHide'
] as const

/** The rail and sidebar chrome flags are strict booleans: anything but `true` turns one off. */
export function sanitizeEdgeChromeSettings(
  updates: Partial<GlobalSettings>,
  sanitized: Partial<GlobalSettings>
): void {
  for (const flag of EDGE_CHROME_FLAGS) {
    if (flag in updates) {
      sanitized[flag] = updates[flag] === true
    }
  }
}
