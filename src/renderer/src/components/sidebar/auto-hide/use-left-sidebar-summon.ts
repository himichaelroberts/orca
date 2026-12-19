import type React from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { useAppStore } from '@/store/index'
import { holdEdgeOpen } from '@/components/edge-auto-hide/edge-hold-registry'
import { edgeCompanion } from '@/components/edge-auto-hide/edge-companions'

const FOCUSABLE =
  'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'

// Clicks in layers opened from the list (menus, dialogs, the board and dashboard sheets) are not clicks outside it.
const OWN_LAYERS =
  '[data-left-sidebar-edge-lip], [data-radix-popper-content-wrapper], [role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]'

function focusInto(panel: HTMLElement): void {
  const target =
    panel.querySelector<HTMLElement>('[aria-current="true"], [aria-current="page"]') ??
    panel.querySelector<HTMLElement>(FOCUSABLE)
  target?.focus({ preventScroll: false })
}

/**
 * ⌘B, the titlebar toggle and rail items on an auto-hidden list: they bring it out with focus inside, and it then
 * stays out until Esc, the key again, a click outside, or a pick inside it. Returns the list's keydown handler (Esc).
 */
export function useLeftSidebarSummon({
  enabled,
  peeking,
  panelRef,
  reveal,
  dismiss,
  revealRail
}: {
  enabled: boolean
  peeking: boolean
  panelRef: React.RefObject<HTMLElement | null>
  reveal: () => void
  dismiss: () => void
  revealRail: boolean
}): (event: React.KeyboardEvent<HTMLElement>) => void {
  const request = useAppStore((s) => s.leftSidebarPeekRequest)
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
      releaseRef.current = holdEdgeOpen('leftSidebar')
      const active = document.activeElement
      returnFocusRef.current =
        active instanceof HTMLElement && !panelRef.current?.contains(active) ? active : null
    }
    focusPendingRef.current = true
    if (revealRail) {
      edgeCompanion('rail')?.reveal()
    }
    reveal()
  }, [request, enabled, peeking, panelRef, putAway, reveal, revealRail])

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

  // Any click outside the list (and the rail beside it) puts a floating list away at once.
  useEffect(() => {
    if (!peeking) {
      return
    }
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Element) || panelRef.current?.contains(target)) {
        return
      }
      if (target.closest(OWN_LAYERS) || edgeCompanion('rail')?.element()?.contains(target)) {
        return
      }
      putAway(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [peeking, panelRef, putAway])

  return useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      // Bubble phase on the list only: fields, menus and dialogs inside it use Esc first.
      if (event.key === 'Escape' && !event.defaultPrevented && peeking && enabled) {
        event.preventDefault()
        putAway(true)
      }
    },
    [peeking, enabled, putAway]
  )
}
