import React from 'react'
import { ChevronLeft, ChevronRight, Pin } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/**
 * The rail's edge pill on a sidebar's inner edge, shown while the panel (`group/edge-panel`) is hovered: a chevron on
 * the docked panel turns auto-hide on, a pin on the floating panel docks it again. Pointer-only; settings and the
 * palette carry the same toggle. Short, so it never covers the length of the resize seam it sits on.
 */
export function EdgePinHandle({
  side,
  autoHide,
  label,
  onToggle
}: {
  /** The window edge the panel hides to; the pill sits on its opposite edge. */
  side: 'left' | 'right'
  autoHide: boolean
  label: string
  onToggle: () => void
}): React.JSX.Element {
  const Icon = autoHide ? Pin : side === 'left' ? ChevronLeft : ChevronRight
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          tabIndex={-1}
          data-edge-pin-handle={side}
          className={cn(
            'group/grab pointer-events-none absolute top-1/2 z-50 flex h-10 w-[14px] -translate-y-1/2 items-center justify-center outline-none group-hover/edge-panel:pointer-events-auto',
            side === 'left' ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2'
          )}
          onClick={onToggle}
        >
          <span
            aria-hidden
            className="pointer-events-none flex h-10 w-[5px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted-foreground/25 text-muted-foreground opacity-0 transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover/edge-panel:opacity-100 group-hover/grab:w-[18px] group-hover/grab:bg-worktree-sidebar group-hover/grab:text-foreground group-hover/grab:shadow-sm group-hover/grab:ring-1 group-hover/grab:ring-worktree-sidebar-border motion-reduce:transition-none"
          >
            <Icon
              size={12}
              strokeWidth={2}
              className="shrink-0 opacity-0 transition-opacity group-hover/grab:opacity-100 motion-reduce:transition-none"
            />
          </span>
        </button>
      </TooltipTrigger>
      <TooltipContent side={side === 'left' ? 'right' : 'left'} sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
