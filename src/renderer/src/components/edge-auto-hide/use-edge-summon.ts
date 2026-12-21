import type React from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { holdEdgeOpen, type EdgePanelId } from './edge-hold-registry'

/** toggle: the panel's key and titlebar toggle; show: an action that needs the panel; tuck: a pick inside it. */
export type EdgePeekMode = 'toggle' | 'show' | 'tuck'
export type EdgePeekRequest = { seq: number; mode: EdgePeekMode }

const FOCUSABLE =
  'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

/** Marks a control elsewhere whose own click toggles the panel (a plugin's rail button), like a titlebar toggle. */
export const EDGE_SUMMON_TOGGLE_ATTRIBUTE = 'data-edge-summon-toggle'

// Clicks on an edge lip, a titlebar toggle or a marked toggle (their own click toggles the panel away) or in layers
// opened from the panel (menus, dialogs, sheets) are not clicks outside it.
const OWN_LAYERS = `[data-edge-lip], .sidebar-toggle, [${EDGE_SUMMON_TOGGLE_ATTRIBUTE}], [data-radix-popper-content-wrapper], [role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]`

function focusInto(panel: HTMLElement): void {
  const target =
    panel.querySelector<HTMLElement>('[aria-current="true"], [aria-current="page"]') ??
    panel.querySelector<HTMLElement>(FOCUSABLE)
  target?.focus({ preventScroll: false })
}

/**
 * Requests for an auto-hidden panel (its key, its titlebar toggle, actions that need it): they bring it out, and it
 * then stays out until Esc, the key again, a click outside, or a pick inside it. Returns the panel's keydown handler.
 */
export function useEdgeSummon({
  panelId,
  request,
  enabled,
  peeking,
  panelRef,
  reveal,
  dismiss,
  companion,
  focusOnShow
}: {
  panelId: EdgePanelId
  request: EdgePeekRequest | null
  enabled: boolean
  peeking: boolean
  panelRef: React.RefObject<HTMLElement | null>
  reveal: () => void
  dismiss: () => void
  /** A docked or floating neighbour that counts as inside (the rail, the side activity bar). */
  companion?: { reveal?: () => void; element: () => HTMLElement | null }
  /** 'show' moves focus in too; 'toggle' always does. */
  focusOnShow: boolean
}): (event: React.KeyboardEvent<HTMLElement>) => void {
  const handledSeqRef = useRef(request?.seq ?? 0)
  const releaseRef = useRef<(() => void) | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const focusPendingRef = useRef(false)

  const release = useCallback(() => {
    releaseRef.current?.()
    releaseRef.current = null
  }, [])

  const putAway = useCallback(
    (restoreFocus: boolean) => {
      const returnTo = returnFocusRef.current
      returnFocusRef.current = null
      focusPendingRef.current = false
      release()
      dismiss()
      if (restoreFocus && returnTo?.isConnected) {
        returnTo.focus({ preventScroll: true })
      }
    },
    [dismiss, release]
  )

  useEffect(() => {
    if (!request || request.seq === handledSeqRef.current) {
      return
    }
    handledSeqRef.current = request.seq
    if (!enabled) {
      return
    }
    if (request.mode === 'tuck' || (request.mode === 'toggle' && peeking)) {
      putAway(request.mode === 'toggle')
      return
    }
    if (!releaseRef.current) {
      releaseRef.current = holdEdgeOpen(panelId)
      const active = document.activeElement
      returnFocusRef.current =
        active instanceof HTMLElement && !panelRef.current?.contains(active) ? active : null
    }
    focusPendingRef.current = request.mode === 'toggle' || focusOnShow
    companion?.reveal?.()
    reveal()
  }, [request, enabled, peeking, panelId, panelRef, putAway, reveal, companion, focusOnShow])

  // Focus once the list is no longer inert.
  useEffect(() => {
    const panel = panelRef.current
    if (peeking && focusPendingRef.current && panel) {
      focusPendingRef.current = false
      focusInto(panel)
    }
    if (!peeking) {
      release()
    }
  }, [peeking, panelRef, release])

  useEffect(() => {
    if (!enabled) {
      release()
    }
  }, [enabled, release])
  useEffect(() => release, [release])

  // Any click outside the panel (and its companion) puts it away at once.
  useEffect(() => {
    if (!peeking) {
      return
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element) || panelRef.current?.contains(target)) {
        return
      }
      if (target.closest(OWN_LAYERS) || companion?.element()?.contains(target)) {
        return
      }
      putAway(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [peeking, panelRef, putAway, companion])

  return useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      // Bubble phase on the panel only: fields, menus and dialogs inside it use Esc first.
      if (event.key === 'Escape' && !event.defaultPrevented && peeking && enabled) {
        event.preventDefault()
        putAway(true)
      }
    },
    [peeking, enabled, putAway]
  )
}
