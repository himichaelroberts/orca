import { app, type BrowserWindow } from 'electron'
import { isBackgroundLaunch } from '../window/activation/foreground-activation-policy'
import {
  COMPANION_PANEL_LEVELS,
  isCompanionSpikeEnabled,
  type CompanionPanelLevel
} from './companion-panel-spec'
import {
  destroyCompanionPanel,
  ensureCompanionPanel,
  getCompanionContentProtection,
  getCompanionPanel,
  getCompanionPanelLevel,
  hideCompanionPanel,
  moveCompanionPanelToNextDisplay,
  setCompanionContentProtection,
  setCompanionPanelLevel,
  showCompanionPanel
} from './companion-panel-host'
import {
  K0_SPIKE_PAGE_URL,
  k0SpikeSetActivationsScript,
  k0SpikeSetBobScript
} from './k0-spike-page'

// K0 float test (docs/companion/TEST-K0.md): dev-only diagnostics around the pet panel. Labels stay untranslated.
const LOG = '[companion-spike]'
const LEVEL_LABELS: Record<CompanionPanelLevel, string> = {
  floating: 'Level: Floating',
  status: 'Level: Status',
  'screen-saver': 'Level: Screen Saver'
}

let bob = false
let skipTransformProcessType = false
let activationsWhileShown = 0
let rendererPid: number | null = null
let listenersInstalled = false
let rebuildMenu: () => void = () => {}

const petVisible = (): boolean => getCompanionPanel('pet')?.isVisible() ?? false

function runInPet(script: string): void {
  void getCompanionPanel('pet')
    ?.webContents.executeJavaScript(script)
    .catch(() => {})
}

// Activation is the main failure signal: a pet tap must never bring Orca forward.
// The count shows in the pet's bubble so it can be read without switching to Orca.
function installActivationListener(): void {
  if (listenersInstalled) {
    return
  }
  listenersInstalled = true
  app.on('did-become-active', () => {
    if (petVisible()) {
      activationsWhileShown += 1
      console.log(`${LOG} Orca became the active app (#${activationsWhileShown})`)
      runInPet(k0SpikeSetActivationsScript(activationsWhileShown))
      rebuildMenu()
    }
  })
}

function createPet(): BrowserWindow {
  const win = ensureCompanionPanel('pet', K0_SPIKE_PAGE_URL, { skipTransformProcessType })
  console.log(`${LOG} pet created (skipTransformProcessType=${skipTransformProcessType})`)
  win.on('focus', () => console.log(`${LOG} pet window took focus (should never happen)`))
  win.on('closed', () => {
    rendererPid = null
    rebuildMenu()
  })
  win.webContents.on('did-finish-load', () => {
    rendererPid = win.webContents.getOSProcessId()
    console.log(`${LOG} renderer pid ${rendererPid}`)
    runInPet(k0SpikeSetBobScript(bob))
    runInPet(k0SpikeSetActivationsScript(activationsWhileShown))
    rebuildMenu()
  })
  return win
}

function togglePet(): void {
  if (petVisible()) {
    hideCompanionPanel('pet')
  } else {
    if (!getCompanionPanel('pet')) {
      createPet()
    }
    installActivationListener()
    activationsWhileShown = 0
    runInPet(k0SpikeSetActivationsScript(0))
    showCompanionPanel('pet')
  }
  rebuildMenu()
}

function setSkipTransform(enabled: boolean): void {
  skipTransformProcessType = enabled
  const wasVisible = petVisible()
  destroyCompanionPanel('pet')
  if (wasVisible) {
    togglePet()
  }
  rebuildMenu()
}

/** Agents verify construction headlessly: create the pet hidden, never show it, leave the Dock alone. */
function createHiddenPetForBackgroundCheck(): void {
  if (getCompanionPanel('pet')) {
    return
  }
  skipTransformProcessType = true
  createPet()
}

/** Absent unless ORCA_COMPANION_SPIKE=1. */
export function createK0SpikeMenu(rebuild: () => void): Electron.MenuItemConstructorOptions | null {
  if (!isCompanionSpikeEnabled()) {
    return null
  }
  rebuildMenu = rebuild
  if (isBackgroundLaunch()) {
    createHiddenPetForBackgroundCheck()
  }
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
        click: (item) => {
          bob = item.checked
          runInPet(k0SpikeSetBobScript(bob))
        }
      },
      { type: 'separator' },
      {
        label: 'Skip Process-Type Transform (Recreates Pet)',
        type: 'checkbox',
        checked: skipTransformProcessType,
        click: (item) => setSkipTransform(item.checked)
      },
      {
        label: 'Restore Dock Icon',
        visible: process.platform === 'darwin',
        click: () => void app.dock?.show()
      },
      { type: 'separator' },
      { label: `Pet Renderer PID: ${rendererPid ?? '—'}`, enabled: false },
      { label: `Orca Activations While Shown: ${activationsWhileShown}`, enabled: false }
    ]
  }
}
