import {
  resolveDesktopAppLink,
  type DesktopLinkApp
} from '../../../../../shared/links/desktop-app-links'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

export type DesktopAppLinkSettings = Partial<
  Pick<
    GlobalSettings,
    'openLinksInDesktopApps' | 'openNotionLinksInDesktopApp' | 'openLinearLinksInDesktopApp'
  >
>

const APP_SETTING_KEYS: Record<DesktopLinkApp, keyof DesktopAppLinkSettings> = {
  notion: 'openNotionLinksInDesktopApp',
  linear: 'openLinearLinksInDesktopApp'
}

const APP_LABELS: Record<DesktopLinkApp, string> = { notion: 'Notion', linear: 'Linear' }

// null until main answers; unknown counts as installed because main re-checks at open time.
let installedApps: ReadonlySet<DesktopLinkApp> | null = null
let watching = false
// Injected by the store so link routing need not import it.
let settingsAccessor: (() => DesktopAppLinkSettings | null | undefined) | null = null

// Node-run tests import link routing without a window.
function desktopShell(): Window['api']['shell'] | undefined {
  return typeof window === 'undefined' ? undefined : window.api?.shell
}

function refreshInstalledApps(): void {
  const query = desktopShell()?.installedDesktopLinkApps
  if (!query) {
    installedApps = new Set()
    return
  }
  void query().then(
    (apps) => {
      installedApps = new Set(apps)
    },
    () => undefined
  )
}

/** Registers the settings source and reads which link apps are installed, again on each window focus. */
export function registerDesktopAppLinkSettingsAccessor(
  fn: () => DesktopAppLinkSettings | null | undefined
): void {
  settingsAccessor = fn
  watchInstalledDesktopLinkApps()
}

function watchInstalledDesktopLinkApps(): void {
  if (watching || typeof window === 'undefined') {
    return
  }
  watching = true
  refreshInstalledApps()
  // Why: some hosts and test stubs give a window without event listeners.
  window.addEventListener?.('focus', refreshInstalledApps)
}

export function isDesktopLinkAppEnabled(
  app: DesktopLinkApp,
  settings: DesktopAppLinkSettings | null | undefined
): boolean {
  return settings?.openLinksInDesktopApps !== false && settings?.[APP_SETTING_KEYS[app]] !== false
}

/** The desktop app a clicked web link goes to under these settings; null keeps it on the web. */
export function desktopAppForLink(
  url: string,
  settings: DesktopAppLinkSettings | null | undefined
): DesktopLinkApp | null {
  const link = resolveDesktopAppLink(url)
  if (
    !link ||
    !isDesktopLinkAppEnabled(link.app, settings) ||
    !desktopShell()?.openDesktopAppLink
  ) {
    return null
  }
  watchInstalledDesktopLinkApps()
  return installedApps === null || installedApps.has(link.app) ? link.app : null
}

/** The desktop app a plain click on this web link hands it to under the current settings. */
export function desktopAppForHttpLink(url: string): DesktopLinkApp | null {
  return desktopAppForLink(url, settingsAccessor?.())
}

export function desktopLinkAppLabel(app: DesktopLinkApp): string {
  return APP_LABELS[app]
}

/** Hands the web link to its desktop app, running fallback when main could not. */
export function openDesktopAppLinkOr(url: string, fallback: () => void): void {
  const open = desktopShell()?.openDesktopAppLink
  if (!open) {
    fallback()
    return
  }
  void open(url).then((opened) => {
    if (!opened) {
      fallback()
    }
  }, fallback)
}

/** Hands the link to its desktop app unless the click asked to stay on the web; true when it tried. */
export function tryDesktopAppHandoff(
  url: string,
  opts: {
    skipDesktopApp?: boolean
    modifierHeld?: boolean
    linkContext?: { isCurrentRequest?: () => boolean }
  },
  fallback: () => void
): boolean {
  if (opts.skipDesktopApp || opts.modifierHeld || !desktopAppForHttpLink(url)) {
    return false
  }
  openDesktopAppLinkOr(url, () => {
    if (opts.linkContext?.isCurrentRequest?.() !== false) {
      fallback()
    }
  })
  return true
}
