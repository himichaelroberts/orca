// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { useAppStore } from '@/store/index'
import { activateListRailItem, isListRailItemActive } from './app-rail-navigation'
import { selectAllProjectsView } from '@/components/sidebar/projects-section-visibility'
import { unfoldProjectsSectionForReveal } from '@/components/sidebar/worktree-list/navigation/reveal-ancestors'

const initial = useAppStore.getState()

afterEach(() => {
  useAppStore.setState(initial, true)
})

it('opens Activity from a rail page, with the list showing it', () => {
  useAppStore.getState().openAutomationsPage()
  useAppStore.getState().setSidebarOpen(false)
  activateListRailItem(useAppStore, 'activity')
  const state = useAppStore.getState()
  expect(state.activeView).toBe('terminal')
  expect(state.sidebarBody).toBe('agents')
  expect(state.sidebarOpen).toBe(true)
  expect(isListRailItemActive(state, 'activity')).toBe(true)
  expect(isListRailItemActive(state, 'workspaces')).toBe(false)
})

it('collapses the list when Activity is clicked while current, as Workspaces does', () => {
  activateListRailItem(useAppStore, 'activity')
  expect(useAppStore.getState().sidebarOpen).toBe(true)
  activateListRailItem(useAppStore, 'activity')
  expect(useAppStore.getState().sidebarOpen).toBe(false)
  // Still Activity's list, so the next click reopens it there.
  expect(useAppStore.getState().sidebarBody).toBe('agents')
})

it('switches from Activity back to Workspaces without collapsing', () => {
  activateListRailItem(useAppStore, 'activity')
  activateListRailItem(useAppStore, 'workspaces')
  const state = useAppStore.getState()
  expect(state.sidebarBody).toBe('workspaces')
  expect(state.sidebarOpen).toBe(true)
})

it('keeps every project one click away with Projects hidden: Workspaces swaps Bots and all projects', () => {
  const state = useAppStore.getState()
  useAppStore.setState({
    settings: { ...state.settings!, botsEnabled: true, sidebarProjectsHidden: true },
    sidebarOpen: false
  })
  // A closed list opens on Bots first.
  activateListRailItem(useAppStore, 'workspaces')
  expect(useAppStore.getState().sidebarOpen).toBe(true)
  expect(selectAllProjectsView(useAppStore.getState())).toBe(false)
  activateListRailItem(useAppStore, 'workspaces')
  expect(selectAllProjectsView(useAppStore.getState())).toBe(true)
  expect(useAppStore.getState().sidebarOpen).toBe(true)
  activateListRailItem(useAppStore, 'workspaces')
  expect(selectAllProjectsView(useAppStore.getState())).toBe(false)
  expect(useAppStore.getState().sidebarOpen).toBe(true)
})

it('opens all projects only for an explicit reveal, and re-issues it so it lands', () => {
  const state = useAppStore.getState()
  useAppStore.setState({
    settings: { ...state.settings!, botsEnabled: true, sidebarProjectsHidden: true }
  })
  const fold = { collapsedGroups: new Set<string>(), toggleGroup: () => {} }
  // A plain workspace switch waits; Bots stays.
  useAppStore.setState({ pendingRevealWorktree: { worktreeId: 'w1', behavior: 'auto' } })
  expect(unfoldProjectsSectionForReveal(fold)).toBe(true)
  expect(selectAllProjectsView(useAppStore.getState())).toBe(false)
  // Reveal current highlights its row: the view opens and the request is a new object, so the reveal reruns.
  const explicit = { worktreeId: 'w1', behavior: 'smooth' as const, highlight: true }
  useAppStore.setState({ pendingRevealWorktree: explicit })
  expect(unfoldProjectsSectionForReveal(fold)).toBe(true)
  expect(selectAllProjectsView(useAppStore.getState())).toBe(true)
  expect(useAppStore.getState().pendingRevealWorktree).toEqual(explicit)
  expect(useAppStore.getState().pendingRevealWorktree).not.toBe(explicit)
  // Shown now, so the reveal goes ahead.
  expect(unfoldProjectsSectionForReveal(fold)).toBe(false)
})
