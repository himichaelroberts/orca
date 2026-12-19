import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import { getDesktopAppLinksSearchEntry } from './browser-desktop-app-links-copy'
import { useTranslate } from '../../../../i18n/use-translate'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { desktopLinkAppLabel } from '@/lib/browser/navigation/desktop-app-link-open'

type DesktopAppLinkSettingKey =
  | 'openLinksInDesktopApps'
  | 'openNotionLinksInDesktopApp'
  | 'openLinearLinksInDesktopApp'

type BrowserDesktopAppLinksSettingProps = {
  settings: Pick<GlobalSettings, DesktopAppLinkSettingKey>
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function BrowserDesktopAppLinksSetting({
  settings,
  updateSettings
}: BrowserDesktopAppLinksSettingProps): React.JSX.Element | null {
  const t = useTranslate()
  const entry = getDesktopAppLinksSearchEntry(t)
  const enabled = settings.openLinksInDesktopApps !== false
  const toggle = (key: DesktopAppLinkSettingKey): void =>
    updateSettings({ [key]: settings[key] === false })
  const apps: { key: DesktopAppLinkSettingKey; label: string }[] = [
    { key: 'openNotionLinksInDesktopApp', label: desktopLinkAppLabel('notion') },
    { key: 'openLinearLinksInDesktopApp', label: desktopLinkAppLabel('linear') }
  ]
  // Desktop apps open from this computer; the web client cannot hand a link to one.
  if (isWebClientLocation()) {
    return null
  }

  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
    >
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={enabled}
        onChange={() => toggle('openLinksInDesktopApps')}
      />
      {enabled ? (
        <div className="ml-4 border-l border-border pl-4">
          {apps.map((app) => (
            <SettingsSwitchRow
              key={app.key}
              label={app.label}
              checked={settings[app.key] !== false}
              onChange={() => toggle(app.key)}
            />
          ))}
        </div>
      ) : null}
    </SearchableSetting>
  )
}
