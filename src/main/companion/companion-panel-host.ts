import { app, BrowserWindow, screen } from 'electron'
import { isBackgroundLaunch } from '../window/activation/foreground-activation-policy'
import {
  COMPANION_PANEL_SPECS,
  companionPanelBounds,
  nextCompanionDisplayId,
  type CompanionPanelLevel,
  type CompanionPanelRole
} from './companion-panel-spec'

type Panel = { window: BrowserWindow; displayId: number | null; level: CompanionPanelLevel }

const panels = new Map<CompanionPanelRole, Panel>()
let contentProtection = true
let listenersInstalled = false

function livePanel(role: CompanionPanelRole): Panel | null {
  const panel = panels.get(role)
  return panel && !panel.window.isDestroyed() ? panel : null
}

function place(panel: Panel, role: CompanionPanelRole, displayId: number | null): void {
  const display =
    screen.getAllDisplays().find((d) => d.id === displayId) ??
    screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  panel.displayId = display.id
  panel.window.setBounds(companionPanelBounds(display.workArea, COMPANION_PANEL_SPECS[role]))
}

function installListeners(): void {
  if (listenersInstalled) {
    return
  }
  listenersInstalled = true
  screen.on('display-removed', () => {
    const ids = screen.getAllDisplays().map((d) => d.id)
    for (const [role, panel] of panels) {
      if (!panel.window.isDestroyed() && !ids.includes(panel.displayId ?? -1)) {
        place(panel, role, screen.getPrimaryDisplay().id)
      }
    }
  })
  app.on('before-quit', () => {
    for (const panel of panels.values()) {
      if (!panel.window.isDestroyed()) {
        panel.window.destroy()
      }
    }
  })
}

export type CompanionPanelCreateOptions = {
  /** Skips Electron's UIElement/Foreground flip; it can hide Orca's Dock icon (TEST-K0 check 2). */
  skipTransformProcessType?: boolean
}

function createPanel(
  role: CompanionPanelRole,
  url: string,
  options: CompanionPanelCreateOptions
): Panel {
  const spec = COMPANION_PANEL_SPECS[role]
  const window = new BrowserWindow({
    // macOS NSPanel: non-activating, floats over full-screen Spaces.
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
    title: role === 'pet' ? 'Orca Companion' : 'Orca Voice Bar',
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: spec.takesKeyboard,
    acceptFirstMouse: true,
    hiddenInMissionControl: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      partition: 'orca-companion-panels'
    }
  })
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) =>
    callback(false)
  )
  window.webContents.session.setPermissionCheckHandler(() => false)
  window.on('closed', () => panels.delete(role))

  // Once, at creation: each call flips the process type and can flash the Dock icon.
  window.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: options.skipTransformProcessType ?? false
  })
  window.setAlwaysOnTop(true, spec.level)
  window.setContentProtection(contentProtection)
  const panel: Panel = { window, displayId: null, level: spec.level }
  place(panel, role, null)
  void window.loadURL(url)
  return panel
}

export function getCompanionPanel(role: CompanionPanelRole): BrowserWindow | null {
  return livePanel(role)?.window ?? null
}

/** Creates hidden on first use and reuses after, so the Spaces setup runs once. */
export function ensureCompanionPanel(
  role: CompanionPanelRole,
  url: string,
  options: CompanionPanelCreateOptions = {}
): BrowserWindow {
  installListeners()
  const panel = livePanel(role) ?? createPanel(role, url, options)
  panels.set(role, panel)
  return panel.window
}

/** Shows without activating Orca; never under a background launch. */
export function showCompanionPanel(role: CompanionPanelRole): boolean {
  const panel = livePanel(role)
  if (!panel) {
    return false
  }
  if (isBackgroundLaunch()) {
    console.warn(`[companion] ${role} not shown: background launch must not reveal windows`)
    return false
  }
  panel.window.showInactive()
  return true
}

export function hideCompanionPanel(role: CompanionPanelRole): void {
  livePanel(role)?.window.hide()
}

export function destroyCompanionPanel(role: CompanionPanelRole): void {
  livePanel(role)?.window.destroy()
  panels.delete(role)
}

export function setCompanionPanelLevel(role: CompanionPanelRole, level: CompanionPanelLevel): void {
  const panel = livePanel(role)
  if (panel) {
    panel.level = level
    panel.window.setAlwaysOnTop(true, level)
  }
}

export function getCompanionPanelLevel(role: CompanionPanelRole): CompanionPanelLevel {
  return livePanel(role)?.level ?? COMPANION_PANEL_SPECS[role].level
}

/** Hides every companion panel from screen capture (the default) or shows them in it. */
export function setCompanionContentProtection(enabled: boolean): void {
  contentProtection = enabled
  for (const panel of panels.values()) {
    if (!panel.window.isDestroyed()) {
      panel.window.setContentProtection(enabled)
    }
  }
}

export function getCompanionContentProtection(): boolean {
  return contentProtection
}

export function moveCompanionPanelToNextDisplay(role: CompanionPanelRole): void {
  const panel = livePanel(role)
  if (panel) {
    const ids = screen.getAllDisplays().map((d) => d.id)
    place(panel, role, nextCompanionDisplayId(ids, panel.displayId))
  }
}
