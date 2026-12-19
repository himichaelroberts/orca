import React from 'react'
import { ChevronLeft, Pin } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * The rail's edge pill on the list's right edge, shown while the list is hovered: a chevron on the docked list turns
 * auto-hide on, a pin on the floating list docks it again. Pointer-only; settings and the palette carry the same toggle.
 * Short, so it never covers the length of the resize seam it sits on.
 */
export function LeftSidebarPinHandle({ autoHide }: { autoHide: boolean }): React.JSX.Element {
  const t = useTranslate()
  const label = autoHide
    ? t('sidebar.autoHide.keepOpen', 'Keep sidebar open')
    : t('sidebar.autoHide.hide', 'Hide sidebar automatically')
  const Icon = autoHide ? Pin : ChevronLeft
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          tabIndex={-1}
          data-left-sidebar-pin-handle=""
          className="group/grab pointer-events-none absolute top-1/2 right-0 z-50 flex h-10 w-[14px] translate-x-1/2 -translate-y-1/2 items-center justify-center outline-none group-hover/left-sidebar:pointer-events-auto"
          onClick={() => {
            void useAppStore.getState().updateSettings({ leftSidebarAutoHide: !autoHide })
          }}
        >
          <span
            aria-hidden
            className="pointer-events-none flex h-10 w-[5px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted-foreground/25 text-muted-foreground opacity-0 transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover/left-sidebar:opacity-100 group-hover/grab:w-[18px] group-hover/grab:bg-worktree-sidebar group-hover/grab:text-foreground group-hover/grab:shadow-sm group-hover/grab:ring-1 group-hover/grab:ring-worktree-sidebar-border motion-reduce:transition-none"
          >
            <Icon
              size={12}
              strokeWidth={2}
              className="shrink-0 opacity-0 transition-opacity group-hover/grab:opacity-100 motion-reduce:transition-none"
            />
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
