import type React from 'react'
import { useEffect } from 'react'
import { holdEdgeOpen } from '@/components/edge-auto-hide/edge-hold-registry'

/**
 * Keeps the floating list out while a press that started inside it is still going (a resize, a section or row drag,
 * a text selection), since the pointer may leave the list long before it lets go.
 */
export function useHoldWhilePressedInside(
  panelRef: React.RefObject<HTMLElement | null>,
  active: boolean
): void {
  useEffect(() => {
    const panel = panelRef.current
    if (!active || !panel) {
      return
    }
    let releasePress: (() => void) | null = null
    let releaseDrag: (() => void) | null = null
    const endPress = (): void => {
      releasePress?.()
      releasePress = null
    }
    const endDrag = (): void => {
      releaseDrag?.()
      releaseDrag = null
    }
    const onPointerDown = (): void => {
      endPress()
      releasePress = holdEdgeOpen('leftSidebar')
    }
    // Native drag cancels the pointer at its start, so a row drag holds until its own end.
    const onDragStart = (): void => {
      endDrag()
      releaseDrag = holdEdgeOpen('leftSidebar')
    }
    panel.addEventListener('pointerdown', onPointerDown, true)
    panel.addEventListener('dragstart', onDragStart, true)
    window.addEventListener('pointerup', endPress, true)
    window.addEventListener('pointercancel', endPress, true)
    window.addEventListener('dragend', endDrag, true)
    window.addEventListener('drop', endDrag, true)
    return () => {
      panel.removeEventListener('pointerdown', onPointerDown, true)
      panel.removeEventListener('dragstart', onDragStart, true)
      window.removeEventListener('pointerup', endPress, true)
      window.removeEventListener('pointercancel', endPress, true)
      window.removeEventListener('dragend', endDrag, true)
      window.removeEventListener('drop', endDrag, true)
      endPress()
      endDrag()
    }
  }, [panelRef, active])
}
