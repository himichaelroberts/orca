import type { SettingsSearchEntry } from '../search/settings-search'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'

const keywords = (): string[] => [
  ...translateSearchKeyword('settings.edgeAutoHide.keyword.autoHide', 'auto-hide'),
  ...translateSearchKeyword('settings.edgeAutoHide.keyword.hide', 'hide'),
  ...translateSearchKeyword('settings.edgeAutoHide.keyword.pin', 'pin'),
  ...translateSearchKeyword('settings.edgeAutoHide.keyword.float', 'float')
]

export const getAppRailAutoHideEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('settings.edgeAutoHide.rail.title', 'Hide the app rail automatically'),
  description: translate(
    'settings.edgeAutoHide.rail.description',
    'The rail waits off the left edge and slides back out when the pointer rests there.'
  ),
  keywords: [...keywords(), ...translateSearchKeyword('settings.edgeAutoHide.keyword.rail', 'rail')]
}))

export const getLeftSidebarAutoHideEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('settings.edgeAutoHide.left.title', 'Hide the left sidebar automatically'),
  description: translate(
    'settings.edgeAutoHide.left.description',
    'The workspace list floats in over the page when the pointer rests on the left edge, or with ⌘B. Nothing resizes.'
  ),
  keywords: [
    ...keywords(),
    ...translateSearchKeyword('auto.components.settings.appearance.search.5bff6a2ef0', 'sidebar')
  ]
}))

export const getRightSidebarAutoHideEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('settings.edgeAutoHide.right.title', 'Hide the right sidebar automatically'),
  description: translate(
    'settings.edgeAutoHide.right.description',
    'The right panel floats in over the page when the pointer rests on the right edge, or with ⌘L. Nothing resizes.'
  ),
  keywords: [
    ...keywords(),
    ...translateSearchKeyword('auto.components.settings.appearance.search.5bff6a2ef0', 'sidebar')
  ]
}))

export function getEdgeAutoHideEntries(): SettingsSearchEntry[] {
  return [getAppRailAutoHideEntry(), getLeftSidebarAutoHideEntry(), getRightSidebarAutoHideEntry()]
}
