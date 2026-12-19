import { app, ipcMain, shell } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  DESKTOP_LINK_APPS,
  DESKTOP_LINK_APP_PROTOCOLS,
  resolveDesktopAppLink,
  type DesktopLinkApp
} from '../../../shared/links/desktop-app-links'

function isAppInstalled(appName: DesktopLinkApp): boolean {
  try {
    return app.getApplicationNameForProtocol(`${DESKTOP_LINK_APP_PROTOCOLS[appName]}//`) !== ''
  } catch {
    return false
  }
}

function installedDesktopLinkApps(): DesktopLinkApp[] {
  return DESKTOP_LINK_APPS.filter(isAppInstalled)
}

// Why: the renderer sends the web link, never a custom-scheme URL, so main alone builds what the OS opens.
async function openDesktopAppLink(rawUrl: unknown): Promise<boolean> {
  const link = typeof rawUrl === 'string' ? resolveDesktopAppLink(rawUrl) : null
  if (!link || new URL(link.url).protocol !== DESKTOP_LINK_APP_PROTOCOLS[link.app]) {
    return false
  }
  if (!isAppInstalled(link.app)) {
    return false
  }
  try {
    await shell.openExternal(link.url)
    return true
  } catch {
    return false
  }
}

export function registerDesktopAppLinkOpenHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('shell:installedDesktopLinkApps', () => installedDesktopLinkApps())
  ipc.handle('shell:openDesktopAppLink', (_event, rawUrl: unknown) => openDesktopAppLink(rawUrl))
}
