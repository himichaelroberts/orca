import { describe, expect, it } from 'vitest'
import { projectPluginPanelRail } from './plugin-list-projection'

describe('projectPluginPanelRail', () => {
  it('projects the title fallback and only the rail-owned icon', () => {
    expect(projectPluginPanelRail({ title: 'Board' })).toEqual({})
    expect(projectPluginPanelRail({ title: 'Board', rail: true })).toEqual({
      rail: { title: 'Board' }
    })
    expect(
      projectPluginPanelRail({ title: 'Board', rail: { title: 'B', icon: 'rocket' } })
    ).toEqual({ rail: { title: 'B', icon: 'rocket' } })
    expect(
      projectPluginPanelRail({ title: 'Board', rail: { icon: { path: 'M4 4h16v16H4z' } } })
    ).toMatchObject({ rail: { title: 'Board', iconPath: { path: 'M4 4h16v16H4z' } } })
  })
})
