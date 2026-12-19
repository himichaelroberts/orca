import React from 'react'
import { Bell, EyeOff, Layers, Plus } from 'lucide-react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'
import { openWorkspaceCreationComposerWithTourHandoff } from '../contextual-tours/workspace-creation-tour-handoff'
import { selectAllProjectsView, selectProjectsSectionHidden } from './projects-section-visibility'

const LINK_CLASS_NAME =
  'cursor-pointer rounded-sm underline underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-worktree-sidebar-ring'

export function showProjectsSection(): void {
  const { updateSettings, setAllProjectsViewOpen } = useAppStore.getState()
  setAllProjectsViewOpen(false)
  void updateSettings({ sidebarProjectsHidden: false })
}

/** With Projects hidden, says so above the toolbar and offers the way back; in the all-projects view, the way to Bots. */
export function ProjectsSectionFooter(): React.JSX.Element | null {
  const t = useTranslate()
  const hidden = useAppStore(selectProjectsSectionHidden)
  const allProjects = useAppStore(selectAllProjectsView)
  // Activity has no rail item, so its bell lived in the hidden header.
  const activityInbox = useAppStore(selectActivityInboxEnabled)
  if (!hidden && !allProjects) {
    return null
  }
  return (
    <div
      data-sidebar-projects-footer={hidden ? 'hidden' : 'all-projects'}
      className="flex min-w-0 items-center gap-1.5 border-t border-worktree-sidebar-section-divider px-3 py-1.5 text-xs text-muted-foreground"
    >
      {hidden ? (
        <>
          <EyeOff className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">{t('sidebar.projectsSection.hidden', 'Projects hidden')}</span>
          <span aria-hidden>·</span>
          <button type="button" className={LINK_CLASS_NAME} onClick={showProjectsSection}>
            {t('sidebar.projectsSection.show', 'Show')}
          </button>
          {/* The hidden header's own controls, so nothing it held is out of reach. */}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {activityInbox ? null : (
              <FooterIconButton
                label={t('dashboard.sidebar.openActivity', 'View activity')}
                onClick={() => useAppStore.getState().setSidebarBody('agents')}
              >
                <Bell className="size-3.5" />
              </FooterIconButton>
            )}
            <FooterIconButton
              label={t('auto.components.sidebar.SidebarHeader.92154beb7e', 'New workspace')}
              onClick={openWorkspaceCreationComposerWithTourHandoff}
            >
              <Plus className="size-3.5" strokeWidth={2.25} />
            </FooterIconButton>
          </span>
        </>
      ) : (
        <>
          <Layers className="size-3.5 shrink-0" aria-hidden />
          <span className="truncate">
            {t('sidebar.projectsSection.allProjects', 'All projects')}
          </span>
          <span aria-hidden>·</span>
          <button
            type="button"
            className={LINK_CLASS_NAME}
            onClick={() => useAppStore.getState().setAllProjectsViewOpen(false)}
          >
            {t('sidebar.projectsSection.backToBots', 'Back to bots')}
          </button>
        </>
      )}
    </div>
  )
}

function FooterIconButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label={label}
          onClick={() => onClick()}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
