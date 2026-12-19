import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SettingsSearchEntry } from '../../search/settings-search'
import { translateSearchKeyword } from '../../search/settings-search-keywords'
import { DESKTOP_LINK_APPS } from '../../../../../../shared/links/desktop-app-links'
import { desktopLinkAppLabel } from '@/lib/browser/navigation/desktop-app-link-open'

export function getDesktopAppLinksSearchEntry(t: Translate = translate): SettingsSearchEntry {
  return {
    title: t(
      'auto.components.settings.BrowserDesktopAppLinksSetting.title',
      'Open links in desktop apps'
    ),
    description: t(
      'auto.components.settings.BrowserDesktopAppLinksSetting.description',
      'Notion and Linear links open in their desktop apps when installed. Hold Shift as you click to keep a link in the browser.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'auto.components.settings.browser.search.2d2d995c58',
        'browser',
        undefined,
        t
      ),
      ...translateSearchKeyword(
        'auto.components.settings.browser.search.bea27bac4b',
        'links',
        undefined,
        t
      ),
      ...translateSearchKeyword(
        'auto.components.settings.browser.search.desktopAppLinks.app',
        'app',
        undefined,
        t
      ),
      ...DESKTOP_LINK_APPS.map(desktopLinkAppLabel)
    ]
  }
}
