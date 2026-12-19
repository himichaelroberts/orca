import { useEffect } from 'react'

export type EdgeSide = 'left' | 'right'

/** The panels that can auto-hide at a window edge; each keeps its own holds. */
export type EdgePanelId = 'rail' | 'leftSidebar' | 'rightSidebar'

// Portaled hover cards and menus read as "pointer left" to the panel that opened them; each holds that panel out here.
const holds: Record<EdgePanelId, number> = { rail: 0, leftSidebar: 0, rightSidebar: 0 }

/** Keeps `panel` out (if peeking) until the returned release runs; releasing twice is harmless. */
export function holdEdgeOpen(panel: EdgePanelId): () => void {
  holds[panel] += 1
  let released = false
  return () => {
    if (!released) {
      released = true
      holds[panel] -= 1
    }
  }
}

export function edgeHeldOpen(panel: EdgePanelId): boolean {
  return holds[panel] > 0
}

/** Holds `panel` out while `active`, e.g. while a hover card opened from it is showing. */
export function useEdgeHoldOpen(panel: EdgePanelId, active: boolean): void {
  useEffect(() => (active ? holdEdgeOpen(panel) : undefined), [panel, active])
}
