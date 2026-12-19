import React from 'react'
import { SidebarToggleIcon } from '@/components/icons/SidebarToggleIcon'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'

/** The side-bar header's own toggle (⌘L), shown while the panel is open. */
export function RightSidebarCloseButton(): React.JSX.Element {
  const t = useTranslate()
  const shortcut = useShortcutLabel('sidebar.right.toggle')
  const toggleRightSidebar = useAppStore((s) => s.toggleRightSidebar)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="sidebar-toggle mr-1"
          onClick={toggleRightSidebar}
          {...keepPaneFocusPressProps}
          aria-label={t('auto.components.right.sidebar.index.e8e2e4ce74', 'Toggle right sidebar')}
        >
          <SidebarToggleIcon side="right" size={16} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {t('auto.components.right.sidebar.index.9fffaf17c1', 'Toggle right sidebar ({{value0}})', {
          value0: shortcut
        })}
      </TooltipContent>
    </Tooltip>
  )
}
