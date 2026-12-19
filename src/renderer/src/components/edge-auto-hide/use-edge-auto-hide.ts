import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isModalBackdropShown } from '@/lib/overlay-interaction/visible-overlay'
import { edgeHideDecision, edgeIntentBlock } from './edge-auto-hide-guards'
import { ensureEdgeEntryTracker, pointerEnteredFromOutside } from './edge-entry-tracker'
import { edgeHeldOpen, type EdgePanelId } from './edge-hold-registry'

/** How long a panel takes to slide in or out (the frames' duration-[420ms]). */
export const EDGE_SLIDE_MS = 420

/** Grace after the pointer leaves, so overshooting the panel by a few pixels does not slam it shut. */
export const EDGE_HIDE_DELAY_MS = 320

export type EdgeAutoHide = {
  /** The auto-hidden panel is floated back over the content. */
  peeking: boolean
  lipHandlers: Pick<React.HTMLAttributes<HTMLElement>, 'onPointerEnter' | 'onPointerLeave'>
  panelHandlers: Pick<React.HTMLAttributes<HTMLElement>, 'onFocusCapture' | 'onBlurCapture'>
  /** Brings the panel out now, as keyboard focus does; it then hides like any peek. */
  reveal: () => void
  /** Puts the panel away now (Esc, a click outside, a pick inside it). */
  dismiss: () => void
}

const OPEN_MENU_OR_DIALOG_SELECTOR =
  '[role="menu"][data-state="open"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'

/** Guard 4: a modal, or a menu or dialog open anywhere, owns the pointer; listboxes are page chrome here, not layers. */
function menuOrDialogOpen(): boolean {
  if (isModalBackdropShown()) {
    return true
  }
  return Array.from(document.querySelectorAll<HTMLElement>(OPEN_MENU_OR_DIALOG_SELECTOR)).some(
    (element) => element.checkVisibility()
  )
}

function keyboardFocusIn(panel: HTMLElement): boolean {
  const active = document.activeElement
  return active instanceof HTMLElement && panel.contains(active) && active.matches(':focus-visible')
}

// Why aria-expanded, not data-state: menu triggers are also tooltip triggers, and Radix lets the tooltip's
// data-state overwrite the menu's, so an open menu's trigger reads data-state="closed".
function panelMenuOpen(panel: HTMLElement): boolean {
  return panel.querySelector('[aria-haspopup][aria-expanded="true"]') !== null
}

function clearTimer(timerRef: React.RefObject<number | null>): void {
  if (timerRef.current !== null) {
    window.clearTimeout(timerRef.current)
    timerRef.current = null
  }
}

type HideInputs = {
  panelId: EdgePanelId
  alsoInside?: () => boolean
  holdWhileOverlayOpen: boolean
  hideMs: number
  hideTimerRef: React.RefObject<number | null>
  pointerInsideRef: React.RefObject<boolean>
  panelRef: React.RefObject<HTMLElement | null>
  setPeeking: (peeking: boolean) => void
}

// Module-level (refs and a state setter in, nothing captured from a render) so the effect that schedules it needs no
// lint suppression, which would make the React Compiler skip the hook.
function scheduleHide(inputs: HideInputs): void {
  const { hideTimerRef, pointerInsideRef, panelRef, setPeeking } = inputs
  clearTimer(hideTimerRef)
  hideTimerRef.current = window.setTimeout(() => {
    hideTimerRef.current = null
    const panel = panelRef.current
    if (!panel) {
      return
    }
    // :hover too, because a panel that slid in under a still pointer may not have had its pointerenter yet.
    const decision = edgeHideDecision({
      pointerInside: pointerInsideRef.current,
      hovered: panel.matches(':hover'),
      menuOpen: panelMenuOpen(panel),
      heldOpen: edgeHeldOpen(inputs.panelId),
      keyboardFocusInside: keyboardFocusIn(panel),
      companionHovered: inputs.alsoInside?.() === true,
      overlayOpen: inputs.holdWhileOverlayOpen && menuOrDialogOpen()
    })
    if (decision === 'stay') {
      return
    }
    // Menus and cards close by many paths, so re-check on the same grace instead of hooking each one.
    if (decision === 'recheck') {
      scheduleHide(inputs)
      return
    }
    // A control the pointer clicked keeps focus after the panel slides away; drop it so nothing focused sits off-screen.
    const active = document.activeElement
    if (active instanceof HTMLElement && panel.contains(active)) {
      active.blur()
    }
    setPeeking(false)
  }, inputs.hideMs)
}

/**
 * Dock-style auto-hide for a panel at a window edge: the edge lip opens it after `intentMs` of hover, keyboard focus
 * opens it at once, and it hides once the pointer has left, nothing opened from it still holds it, and keyboard focus
 * has moved elsewhere. Off, it reports never peeking and does nothing.
 */
export function useEdgeAutoHide({
  panelId,
  enabled,
  panelRef,
  intentMs,
  hideMs = EDGE_HIDE_DELAY_MS,
  alsoInside,
  holdWhileOverlayOpen = false
}: {
  /** Which panel this is; holds placed on it (`holdEdgeOpen`) keep it out. */
  panelId: EdgePanelId
  enabled: boolean
  panelRef: React.RefObject<HTMLElement | null>
  intentMs: number
  hideMs?: number
  /** A companion the pointer may rest on without the panel hiding (the rail beside the left sidebar). */
  alsoInside?: () => boolean
  /** Stay out while any menu or dialog is open (row context menus and dialogs opened from the panel). */
  holdWhileOverlayOpen?: boolean
}): EdgeAutoHide {
  const [peeking, setPeeking] = useState(false)
  const pointerInsideRef = useRef(false)
  const openTimerRef = useRef<number | null>(null)
  const hideTimerRef = useRef<number | null>(null)

  // Turning auto-hide on from the panel itself keeps it out under the pointer; it then hides like a peek once its
  // menu closes and the pointer leaves. Turning it off docks the panel, so there is nothing to peek.
  const [prevEnabled, setPrevEnabled] = useState(enabled)
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled)
    setPeeking(enabled)
  }

  const hideInputs = useCallback(
    (): HideInputs => ({
      panelId,
      alsoInside,
      holdWhileOverlayOpen,
      hideMs,
      hideTimerRef,
      pointerInsideRef,
      panelRef,
      setPeeking
    }),
    [panelId, alsoInside, holdWhileOverlayOpen, hideMs, panelRef]
  )

  const pointerLeft = useCallback((): void => {
    pointerInsideRef.current = false
    if (peeking) {
      scheduleHide(hideInputs())
    }
  }, [peeking, hideInputs])

  useEffect(() => {
    if (enabled) {
      ensureEdgeEntryTracker()
    } else {
      pointerInsideRef.current = false
    }
    return () => {
      clearTimer(openTimerRef)
      clearTimer(hideTimerRef)
    }
  }, [enabled])

  // A peek that opened with the pointer elsewhere (keyboard focus, or turning auto-hide on) still needs a hide check.
  useEffect(() => {
    if (enabled && peeking && !pointerInsideRef.current) {
      scheduleHide(hideInputs())
    }
  }, [enabled, peeking, hideInputs])

  // Native, not React: React's enter/leave follow the fiber tree, so a portaled menu still counts as inside the panel.
  useEffect(() => {
    const panel = panelRef.current
    if (!enabled || !panel) {
      return
    }
    const enter = (): void => {
      pointerInsideRef.current = true
      clearTimer(hideTimerRef)
    }
    panel.addEventListener('pointerenter', enter)
    panel.addEventListener('pointerleave', pointerLeft)
    return () => {
      panel.removeEventListener('pointerenter', enter)
      panel.removeEventListener('pointerleave', pointerLeft)
    }
  }, [enabled, pointerLeft, panelRef])

  const reveal = useCallback(() => {
    clearTimer(hideTimerRef)
    setPeeking(true)
  }, [])
  const dismiss = useCallback(() => {
    clearTimer(openTimerRef)
    clearTimer(hideTimerRef)
    pointerInsideRef.current = false
    const panel = panelRef.current
    const active = document.activeElement
    if (panel && active instanceof HTMLElement && panel.contains(active)) {
      active.blur()
    }
    setPeeking(false)
  }, [panelRef])

  if (!enabled) {
    return { peeking: false, lipHandlers: {}, panelHandlers: {}, reveal, dismiss }
  }

  const intentBlocked = (buttons: number): boolean =>
    edgeIntentBlock({
      buttons,
      enteredFromOutside: pointerEnteredFromOutside(),
      overlayOpen: menuOrDialogOpen()
    }) !== null

  return {
    peeking,
    reveal,
    dismiss,
    lipHandlers: {
      onPointerEnter: (event) => {
        // A drag (text selection, pane or list resize), a pointer just in from another display, or an open menu or
        // dialog is not a request for the panel.
        if (intentBlocked(event.buttons)) {
          return
        }
        // The edge counts as the panel: the panel slides in under a resting pointer, and hover on a moving element
        // only updates on the next pointer move, so until then the lip is where the pointer is known to be.
        pointerInsideRef.current = true
        clearTimer(hideTimerRef)
        clearTimer(openTimerRef)
        openTimerRef.current = window.setTimeout(() => {
          openTimerRef.current = null
          // A menu or dialog that opened during the intent (a shortcut) still wins.
          if (!menuOrDialogOpen()) {
            setPeeking(true)
          }
        }, intentMs)
      },
      // Fires on the first move after the peek makes the lip inert: onto the panel (whose enter follows and cancels
      // the hide) or away from it.
      onPointerLeave: () => {
        clearTimer(openTimerRef)
        pointerLeft()
      }
    },
    panelHandlers: {
      onFocusCapture: (event) => {
        // Only keyboard focus (Tab, F6, roving) pulls the panel out; programmatic focus recovery after a click does
        // not. React also bubbles focus from portaled menus and dialogs opened from the panel; those must not either.
        const target = event.target
        if (
          target instanceof HTMLElement &&
          panelRef.current?.contains(target) &&
          target.matches(':focus-visible')
        ) {
          clearTimer(hideTimerRef)
          setPeeking(true)
        }
      },
      onBlurCapture: () => {
        if (peeking && !pointerInsideRef.current) {
          scheduleHide(hideInputs())
        }
      }
    }
  }
}
