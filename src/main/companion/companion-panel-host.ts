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

function createPanel(role: CompanionPanelRole, url: string): Panel {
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
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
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

/** Shows without activating Orca; creates on first use and reuses after, so setup runs once. */
export function showCompanionPanel(role: CompanionPanelRole, url: string): BrowserWindow | null {
  if (isBackgroundLaunch()) {
    console.warn(`[companion] ${role} not shown: background launch must not reveal windows`)
    return null
  }
  installListeners()
  const panel = livePanel(role) ?? createPanel(role, url)
  panels.set(role, panel)
  panel.window.showInactive()
  return panel.window
}

export function hideCompanionPanel(role: CompanionPanelRole): void {
  livePanel(role)?.window.hide()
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
