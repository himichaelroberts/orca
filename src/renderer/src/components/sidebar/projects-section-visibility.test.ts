import { describe, expect, it } from 'vitest'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import {
  selectAllProjectsView,
  selectProjectsHiddenSetting,
  selectProjectsSectionHidden
} from './projects-section-visibility'

function state(over: {
  botsEnabled?: boolean
  hidden?: boolean
  body?: 'workspaces' | 'agents'
  allProjects?: boolean
}) {
  const visibility: Parameters<typeof selectProjectsSectionHidden>[0] = {
    settings: {
      ...getDefaultSettings('/home/me'),
      botsEnabled: over.botsEnabled ?? true,
      sidebarProjectsHidden: over.hidden
    },
    orcaProfileAuthStatus: null,
    sidebarBody: over.body ?? 'workspaces',
    allProjectsViewOpen: over.allProjects ?? false
  }
  return visibility
}

describe('projects section visibility', () => {
  it('never hides Projects unless Bots heads the list, so no project is left without a section', () => {
    for (const botsEnabled of [true, false]) {
      for (const body of ['workspaces', 'agents'] as const) {
        for (const allProjects of [true, false]) {
          const s = state({ botsEnabled, hidden: true, body, allProjects })
          const botsShown = botsEnabled && body === 'workspaces'
          expect(selectProjectsHiddenSetting(s)).toBe(botsShown)
          expect(selectProjectsSectionHidden(s)).toBe(botsShown && !allProjects)
          expect(selectAllProjectsView(s)).toBe(botsShown && allProjects)
        }
      }
    }
  })

  it('ignores a leftover all-projects view once Hide Projects is off', () => {
    const s = state({ hidden: false, allProjects: true })
    expect(selectAllProjectsView(s)).toBe(false)
    expect(selectProjectsSectionHidden(s)).toBe(false)
  })
})
