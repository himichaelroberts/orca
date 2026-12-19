import React from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { selectAllProjectsView, selectSidebarBotsShown } from '../../projects-section-visibility'
import { showProjectsSection } from '../../ProjectsSectionFooter'

/** Workspace options row: hides the Projects section while Bots heads the list; from the all-projects view, shows it again. */
export function HideProjectsSectionMenuItem(): React.JSX.Element | null {
  const t = useTranslate()
  const botsShown = useAppStore(selectSidebarBotsShown)
  const allProjects = useAppStore(selectAllProjectsView)
  if (!botsShown) {
    return null
  }
  return (
    <>
      <DropdownMenuSeparator />
      {allProjects ? (
        <DropdownMenuItem onSelect={showProjectsSection}>
          <Eye className="size-3.5" aria-hidden />
          {t('sidebar.projectsSection.showSection', 'Show Projects section')}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem
          data-hide-projects-section=""
          onSelect={() =>
            void useAppStore.getState().updateSettings({ sidebarProjectsHidden: true })
          }
        >
          <EyeOff className="size-3.5" aria-hidden />
          {t('sidebar.projectsSection.hideSection', 'Hide Projects section')}
        </DropdownMenuItem>
      )}
    </>
  )
}
