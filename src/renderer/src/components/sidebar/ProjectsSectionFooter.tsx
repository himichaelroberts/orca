import React from 'react'
import { EyeOff, Layers } from 'lucide-react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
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
