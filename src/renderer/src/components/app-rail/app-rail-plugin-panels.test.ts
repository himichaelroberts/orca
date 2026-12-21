// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import type {
  PluginHostListEntry,
  PluginHostPanel,
  PluginHostStatus
} from '../../../../shared/plugins/plugin-list-entry'
import {
  collectRailPluginPanels,
  isPluginPanelShownFromRail,
  togglePluginPanelFromRail
} from './app-rail-plugin-panels'

const initial = useAppStore.getState()
afterEach(() => {
  useAppStore.setState(initial, true)
})

const TAB = 'plugin:acme.board/main' as const

function plugin(
  pluginKey: string,
  status: PluginHostStatus,
  panels: PluginHostPanel[],
  iconUrl?: string
): PluginHostListEntry {
  const entry: PluginHostListEntry = {
    pluginKey,
    consentFingerprint: null,
    name: pluginKey,
    version: '1.0.0',
    publisher: 'acme',
    status,
    needsReconsent: false,
    isDev: false,
    official: false,
    bundled: false,
    capabilities: [],
    commands: [],
    hasWorker: false,
    restarts: 0,
    panels
  }
  return iconUrl ? { ...entry, images: { icon: { url: iconUrl, alt: '' } } } : entry
}

function panel(key: string, extra: Partial<PluginHostPanel> = {}): PluginHostPanel {
  return { id: 'main', title: 'Board', tabKey: `plugin:${key}/main`, ...extra }
}

describe('collectRailPluginPanels', () => {
  it('lists only panels that asked for the rail, of enabled plugins', () => {
    const rail = { title: 'Board' }
    const entries = collectRailPluginPanels([
      plugin('acme.board', 'running', [panel('acme.board', { rail })]),
      plugin('acme.idle', 'idle', [panel('acme.idle', { rail })]),
      plugin('acme.off', 'disabled', [panel('acme.off', { rail })]),
      plugin('acme.broken', 'errored', [panel('acme.broken', { rail })]),
      plugin('acme.plain', 'running', [panel('acme.plain')])
    ])
    expect(entries.map((entry) => entry.tabKey)).toEqual([
      'plugin:acme.board/main',
      'plugin:acme.idle/main'
    ])
  })

  it('draws the rail icon, else the panel icon, else the plugin image', () => {
    const image = 'orca-plugin-image://acme.board/icon'
    const [own, inherited, imageOnly] = collectRailPluginPanels([
      plugin('a.one', 'running', [
        panel('a.one', { icon: 'gauge', rail: { title: 'One', icon: 'rocket' } })
      ]),
      plugin('a.two', 'running', [panel('a.two', { icon: 'gauge', rail: { title: 'Two' } })]),
      plugin('a.three', 'running', [panel('a.three', { rail: { title: 'Three' } })], image)
    ])
    expect(own?.icon).toEqual({ icon: 'rocket' })
    expect(inherited?.icon).toEqual({ icon: 'gauge' })
    expect(imageOnly).toMatchObject({ icon: {}, imageUrl: image })
  })
})

describe('togglePluginPanelFromRail', () => {
  it('opens the docked sidebar on the panel, and closes it on a second click', () => {
    useAppStore.setState({ rightSidebarOpen: false, rightSidebarTab: 'explorer' })
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState()).toMatchObject({ rightSidebarOpen: true, rightSidebarTab: TAB })
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState()).toMatchObject({ rightSidebarOpen: false, rightSidebarTab: TAB })
  })

  it('switches an open sidebar showing another tab instead of closing it', () => {
    useAppStore.setState({ rightSidebarOpen: true, rightSidebarTab: 'explorer' })
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState()).toMatchObject({ rightSidebarOpen: true, rightSidebarTab: TAB })
  })

  it('judges by the tab on screen, not the stored one', () => {
    useAppStore.setState({
      rightSidebarOpen: true,
      rightSidebarTab: TAB,
      rightSidebarEffectiveTab: 'explorer'
    })
    expect(isPluginPanelShownFromRail(useAppStore.getState(), TAB)).toBe(false)
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState().rightSidebarOpen).toBe(true)
  })

  it('leaves a page without a right sidebar for the workspace first', () => {
    useAppStore.getState().openAutomationsPage()
    useAppStore.setState({ rightSidebarOpen: true, rightSidebarTab: TAB })
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState()).toMatchObject({
      activeView: 'terminal',
      rightSidebarOpen: true,
      rightSidebarTab: TAB
    })
  })

  it('with auto-hide, asks the floating sidebar to show and then to tuck away', () => {
    const state = useAppStore.getState()
    useAppStore.setState({
      settings: { ...state.settings!, rightSidebarAutoHide: true },
      rightSidebarOpen: false,
      rightSidebarPeekRequest: null
    })
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState().rightSidebarPeekRequest).toEqual({ seq: 1, mode: 'show' })
    // The float mirrors the peek into rightSidebarOpen once it is out.
    useAppStore.setState({ rightSidebarOpen: true })
    togglePluginPanelFromRail(useAppStore, TAB)
    expect(useAppStore.getState().rightSidebarPeekRequest).toEqual({ seq: 2, mode: 'tuck' })
  })
})
