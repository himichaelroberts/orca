import { app } from 'electron'
import {
  COMPANION_PANEL_LEVELS,
  isCompanionSpikeEnabled,
  type CompanionPanelLevel
} from './companion-panel-spec'
import {
  getCompanionContentProtection,
  getCompanionPanel,
  getCompanionPanelLevel,
  hideCompanionPanel,
  moveCompanionPanelToNextDisplay,
  setCompanionContentProtection,
  setCompanionPanelLevel,
  showCompanionPanel
} from './companion-panel-host'
import { K0_SPIKE_PAGE_URL, k0SpikeSetBobScript } from './k0-spike-page'

// K0 float test (TEST-K0.md): dev-only diagnostics around the pet panel. Labels stay untranslated.
const LOG = '[companion-spike]'
const LEVEL_LABELS: Record<CompanionPanelLevel, string> = {
  floating: 'Level: Floating',
  status: 'Level: Status',
  'screen-saver': 'Level: Screen Saver'
}

let bob = false
let activationsWhileShown = 0
let rendererPid: number | null = null
let activationListenerInstalled = false
let rebuildMenu: () => void = () => {}

const petVisible = (): boolean => getCompanionPanel('pet')?.isVisible() ?? false

// Activation is the main failure signal: a pet tap must never bring Orca forward.
function installActivationListener(): void {
  if (activationListenerInstalled) {
    return
  }
  activationListenerInstalled = true
  app.on('did-become-active', () => {
    if (petVisible()) {
      activationsWhileShown += 1
      console.log(`${LOG} Orca became the active app (#${activationsWhileShown})`)
      rebuildMenu()
    }
  })
}

function togglePet(): void {
  if (petVisible()) {
    hideCompanionPanel('pet')
    rebuildMenu()
    return
  }
  const isNew = getCompanionPanel('pet') === null
  const win = showCompanionPanel('pet', K0_SPIKE_PAGE_URL)
  if (!win) {
    return
  }
  installActivationListener()
  activationsWhileShown = 0
  if (isNew) {
    win.on('focus', () => console.log(`${LOG} pet window took focus (should never happen)`))
    win.on('closed', () => {
      rendererPid = null
      rebuildMenu()
    })
    win.webContents.on('did-finish-load', () => {
      rendererPid = win.webContents.getOSProcessId()
      console.log(`${LOG} renderer pid ${rendererPid}`)
      void win.webContents.executeJavaScript(k0SpikeSetBobScript(bob)).catch(() => {})
      rebuildMenu()
    })
  }
  rebuildMenu()
}

function setBob(enabled: boolean): void {
  bob = enabled
  void getCompanionPanel('pet')
    ?.webContents.executeJavaScript(k0SpikeSetBobScript(enabled))
    .catch(() => {})
}

/** Absent unless ORCA_COMPANION_SPIKE=1. */
export function createK0SpikeMenu(rebuild: () => void): Electron.MenuItemConstructorOptions | null {
  if (!isCompanionSpikeEnabled()) {
    return null
  }
  rebuildMenu = rebuild
  const visible = petVisible()
  const level = getCompanionPanelLevel('pet')
  return {
    label: 'Companion Spike',
    submenu: [
      { label: 'Show Pet', type: 'checkbox', checked: visible, click: togglePet },
      {
        label: 'Move Pet to Next Display',
        enabled: visible,
        click: () => moveCompanionPanelToNextDisplay('pet')
      },
      { type: 'separator' },
      ...COMPANION_PANEL_LEVELS.map((option): Electron.MenuItemConstructorOptions => ({
        label: LEVEL_LABELS[option],
        type: 'radio',
        checked: level === option,
        enabled: visible,
        click: () => setCompanionPanelLevel('pet', option)
      })),
      { type: 'separator' },
      {
        label: 'Hide from Screen Sharing',
        type: 'checkbox',
        checked: getCompanionContentProtection(),
        click: (item) => setCompanionContentProtection(item.checked)
      },
      {
        label: 'Animate (Bob)',
        type: 'checkbox',
        checked: bob,
        click: (item) => setBob(item.checked)
      },
      { type: 'separator' },
      { label: `Pet Renderer PID: ${rendererPid ?? '—'}`, enabled: false },
      { label: `Orca Activations While Shown: ${activationsWhileShown}`, enabled: false }
    ]
  }
}
