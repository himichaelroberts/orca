import type React from 'react'
import { useLayoutEffect, useRef } from 'react'
import type { EdgePanelId } from './edge-hold-registry'

type LipHandlers = Pick<React.HTMLAttributes<HTMLElement>, 'onPointerEnter' | 'onPointerLeave'>

/** What a panel at the same edge needs from another: its lip (one lip serves both), its reveal, and its element. */
export type EdgeCompanion = {
  lipHandlers: () => LipHandlers
  reveal: () => void
  element: () => HTMLElement | null
}

const companions = new Map<EdgePanelId, EdgeCompanion>()

export function edgeCompanion(panel: EdgePanelId): EdgeCompanion | undefined {
  return companions.get(panel)
}

/** Publishes `panel` to its edge neighbours, always with this render's handlers. */
export function useEdgeCompanion(
  panel: EdgePanelId,
  current: {
    lipHandlers: LipHandlers
    reveal: () => void
    panelRef: React.RefObject<HTMLElement | null>
  }
): void {
  const latest = useRef(current)
  useLayoutEffect(() => {
    latest.current = current
  })
  useLayoutEffect(() => {
    const companion: EdgeCompanion = {
      lipHandlers: () => latest.current.lipHandlers,
      reveal: () => latest.current.reveal(),
      element: () => latest.current.panelRef.current
    }
    companions.set(panel, companion)
    return () => {
      if (companions.get(panel) === companion) {
        companions.delete(panel)
      }
    }
  }, [panel])
}
