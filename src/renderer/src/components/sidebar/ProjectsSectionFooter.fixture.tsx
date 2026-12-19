import React from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { ProjectsSectionFooter } from './ProjectsSectionFooter'

const hiddenSettings = {
  ...getDefaultSettings('/home/me'),
  botsEnabled: true,
  sidebarProjectsHidden: true
}

function Frame(): React.JSX.Element {
  return (
    <div className="bg-worktree-sidebar text-worktree-sidebar-foreground">
      <ProjectsSectionFooter />
    </div>
  )
}

export const hidden = defineFixture({
  width: 280,
  store: { settings: hiddenSettings },
  render: () => <Frame />
})

export const allProjects = defineFixture({
  width: 280,
  store: { settings: hiddenSettings, allProjectsViewOpen: true },
  render: () => <Frame />
})
