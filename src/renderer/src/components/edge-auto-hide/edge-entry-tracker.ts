/** How far inside every window edge the pointer must move before an edge it crossed coming in can open a panel. */
export const EDGE_SETTLE_PX = 24

type PointerTarget = Pick<
  Window,
  'addEventListener' | 'removeEventListener' | 'innerWidth' | 'innerHeight'
>

/**
 * Tracks a pointer that came into the window across an edge (from another display or an app beside Orca): until it
 * has moved clear of the edges, it must not open anything. Starts settled, since the pointer is inside at launch.
 */
export function createEdgeEntryTracker(target: PointerTarget): {
  enteredFromOutside: () => boolean
  dispose: () => void
} {
  let outside = false
  const left = (event: PointerEvent): void => {
    // A pointerout to nothing is the pointer leaving the window, not moving between elements.
    if (event.relatedTarget === null) {
      outside = true
    }
  }
  const moved = (event: PointerEvent): void => {
    if (
      outside &&
      event.clientX >= EDGE_SETTLE_PX &&
      event.clientY >= EDGE_SETTLE_PX &&
      event.clientX <= target.innerWidth - EDGE_SETTLE_PX &&
      event.clientY <= target.innerHeight - EDGE_SETTLE_PX
    ) {
      outside = false
    }
  }
  target.addEventListener('pointerout', left, true)
  target.addEventListener('pointermove', moved, true)
  return {
    enteredFromOutside: () => outside,
    dispose: () => {
      target.removeEventListener('pointerout', left, true)
      target.removeEventListener('pointermove', moved, true)
    }
  }
}

let shared: ReturnType<typeof createEdgeEntryTracker> | null = null

/** One tracker for the window, started on first use; every edge reads it. */
export function pointerEnteredFromOutside(): boolean {
  return shared?.enteredFromOutside() ?? false
}

export function ensureEdgeEntryTracker(): void {
  if (!shared && typeof window !== 'undefined') {
    shared = createEdgeEntryTracker(window)
  }
}
