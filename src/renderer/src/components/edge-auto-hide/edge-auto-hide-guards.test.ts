import { describe, expect, it } from 'vitest'
import { edgeHideDecision } from './edge-auto-hide-guards'

describe('edgeHideDecision', () => {
  // A companion or an open overlay sends no leave of its own to this panel, so it must recheck: 'stay' would strand
  // the panel out forever, 'hide' would pull it from under the pointer.
  it('rechecks, never stays or hides, while only a companion or an overlay holds it', () => {
    for (const [companionHovered, overlayOpen] of [
      [true, false],
      [false, true],
      [true, true]
    ]) {
      expect(
        edgeHideDecision({
          pointerInside: false,
          hovered: false,
          menuOpen: false,
          heldOpen: false,
          keyboardFocusInside: false,
          companionHovered,
          overlayOpen
        })
      ).toBe('recheck')
    }
  })
})
