/** Why a resting pointer on the edge lip must not open the panel; null when it may. */
export type EdgeIntentBlock = 'button-held' | 'entered-from-outside' | 'overlay-open' | null

/** Guards 1–4 of the plan: a drag, a pointer just in from outside the window, or an open menu or dialog never opens an edge. */
export function edgeIntentBlock(input: {
  buttons: number
  enteredFromOutside: boolean
  overlayOpen: boolean
}): EdgeIntentBlock {
  if (input.buttons !== 0) {
    return 'button-held'
  }
  if (input.enteredFromOutside) {
    return 'entered-from-outside'
  }
  return input.overlayOpen ? 'overlay-open' : null
}

/**
 * After the hide grace: `stay` while the pointer is over the panel (it never left), `recheck` while something opened
 * from it still holds it out (a menu, a held hover card, keyboard focus), else `hide`.
 */
export function edgeHideDecision(input: {
  pointerInside: boolean
  hovered: boolean
  menuOpen: boolean
  heldOpen: boolean
  keyboardFocusInside: boolean
  /** The pointer rests on a companion panel; recheck, since the companion's own leave never reaches this panel. */
  companionHovered?: boolean
  /** A menu or dialog is open anywhere, for panels whose layers (context menus, dialogs) carry no aria-expanded. */
  overlayOpen?: boolean
}): 'stay' | 'recheck' | 'hide' {
  if (input.pointerInside || input.hovered) {
    return 'stay'
  }
  if (
    input.menuOpen ||
    input.heldOpen ||
    input.keyboardFocusInside ||
    input.companionHovered === true ||
    input.overlayOpen === true
  ) {
    return 'recheck'
  }
  return 'hide'
}
