// @vitest-environment happy-dom
import React, { useRef } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EDGE_HIDE_DELAY_MS, useEdgeAutoHide } from './use-edge-auto-hide'
import { holdEdgeOpen } from './edge-hold-registry'

const INTENT_MS = 200

function Harness(): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null)
  const { peeking, lipHandlers, panelHandlers } = useEdgeAutoHide({
    panelId: 'rail',
    enabled: true,
    panelRef,
    intentMs: INTENT_MS
  })
  return (
    <div>
      <div data-testid="lip" {...lipHandlers} />
      <div data-testid="panel" ref={panelRef} data-peeking={peeking} {...panelHandlers} />
    </div>
  )
}

function setup(): { lip: HTMLElement; peeking: () => boolean } {
  const view = render(<Harness />)
  const panel = view.getByTestId('panel')
  return {
    lip: view.getByTestId('lip'),
    peeking: () => panel.getAttribute('data-peeking') === 'true'
  }
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useEdgeAutoHide guards', () => {
  it('opens only after the pointer rests the full intent on the lip; passing through does nothing', () => {
    const { lip, peeking } = setup()
    fireEvent.pointerEnter(lip, { buttons: 0 })
    advance(INTENT_MS - 1)
    fireEvent.pointerLeave(lip, { relatedTarget: document.body })
    advance(INTENT_MS)
    expect(peeking()).toBe(false)

    fireEvent.pointerEnter(lip, { buttons: 0 })
    advance(INTENT_MS)
    expect(peeking()).toBe(true)
  })

  it('ignores an edge reached with a button held (a selection, resize or drag)', () => {
    const { lip, peeking } = setup()
    fireEvent.pointerEnter(lip, { buttons: 1 })
    advance(INTENT_MS * 2)
    expect(peeking()).toBe(false)
  })

  it('ignores a pointer that came into the window across the edge until it has moved inside', () => {
    const { lip, peeking } = setup()
    fireEvent.pointerOut(window.document.body, { relatedTarget: null })
    fireEvent.pointerEnter(lip, { buttons: 0 })
    advance(INTENT_MS * 2)
    expect(peeking()).toBe(false)
    fireEvent.pointerLeave(lip, { relatedTarget: document.body })

    fireEvent.pointerMove(window.document.body, { clientX: 300, clientY: 300 })
    fireEvent.pointerEnter(lip, { buttons: 0 })
    advance(INTENT_MS)
    expect(peeking()).toBe(true)
  })

  it('stays out while something opened from it holds the edge, and hides once released', () => {
    const { lip, peeking } = setup()
    fireEvent.pointerEnter(lip, { buttons: 0 })
    advance(INTENT_MS)
    expect(peeking()).toBe(true)

    const release = holdEdgeOpen('rail')
    fireEvent.pointerLeave(lip, { relatedTarget: document.body })
    advance(EDGE_HIDE_DELAY_MS * 3)
    expect(peeking()).toBe(true)

    release()
    advance(EDGE_HIDE_DELAY_MS)
    expect(peeking()).toBe(false)
  })
})
