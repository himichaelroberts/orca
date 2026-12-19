import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { selectRightSidebarAutoHide } from '@/store/slices/right-sidebar/right-sidebar-state'
import { EDGE_SLIDE_MS, useEdgeAutoHide } from '@/components/edge-auto-hide/use-edge-auto-hide'
import { useEdgeSummon } from '@/components/edge-auto-hide/use-edge-summon'
import { useHoldWhilePressedInside } from '@/components/edge-auto-hide/use-hold-while-pressed-inside'
import { EdgePinHandle } from '@/components/edge-auto-hide/EdgePinHandle'
import { edgeSlideMs, setEdgeAutoHide } from '@/components/edge-auto-hide/edge-auto-hide-toggle'
import { useTranslate } from '@/i18n/use-translate'

/** A side panel covers far more of the page than the rail, so it waits for a firmer rest at the edge. */
export const RIGHT_SIDEBAR_PEEK_INTENT_MS = 200

/**
 * The right panel's auto-hide: it floats in over the content from the right edge (left of a docked side activity
 * bar), so nothing beside it resizes. While it floats, `rightSidebarOpen` mirrors whether it is out, so the panels'
 * own open checks (watchers, keys, polling) follow what is on screen.
 */
export function useRightSidebarFloat({ activityBarWidth }: { activityBarWidth: number }) {
  const t = useTranslate()
  const floating = useAppStore(selectRightSidebarAutoHide)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const activityBarRef = useRef<HTMLDivElement | null>(null)
  const lipRef = useRef<HTMLDivElement | null>(null)
  // The lip counts as the panel: past the docked activity bar the shell's inset leaves nothing else at the very edge,
  // so a pointer resting there would otherwise hide the panel and reopen it in a loop.
  const besideHovered = useCallback(
    () =>
      activityBarRef.current?.matches(':hover') === true ||
      lipRef.current?.matches(':hover') === true,
    []
  )
  const { peeking, lipHandlers, panelHandlers, reveal, dismiss } = useEdgeAutoHide({
    panelId: 'rightSidebar',
    enabled: floating,
    panelRef,
    intentMs: RIGHT_SIDEBAR_PEEK_INTENT_MS,
    alsoInside: besideHovered,
    holdWhileOverlayOpen: true
  })
  // The docked choice is put back when auto-hide goes off, since the mirror below overwrites it.
  useLayoutEffect(() => {
    if (!floating) {
      return undefined
    }
    const docked = useAppStore.getState().rightSidebarOpen
    return () => useAppStore.setState({ rightSidebarOpen: docked })
  }, [floating])
  // Out at once; back only once the slide has finished, so the panel keeps its content while it slides away.
  useEffect(() => {
    if (!floating || useAppStore.getState().rightSidebarOpen === peeking) {
      return undefined
    }
    if (peeking) {
      useAppStore.setState({ rightSidebarOpen: true })
      return undefined
    }
    const timer = window.setTimeout(
      () => useAppStore.setState({ rightSidebarOpen: false }),
      edgeSlideMs(EDGE_SLIDE_MS)
    )
    return () => window.clearTimeout(timer)
  }, [floating, peeking])
  useHoldWhilePressedInside('rightSidebar', panelRef, peeking)
  const request = useAppStore((s) => s.rightSidebarPeekRequest)
  const companion = useMemo(() => ({ element: () => activityBarRef.current }), [])
  const onKeyDown = useEdgeSummon({
    panelId: 'rightSidebar',
    request,
    enabled: floating,
    peeking,
    panelRef,
    reveal,
    dismiss,
    companion,
    // Actions that open a panel tab (checks, bot settings) show it without taking focus from where the user works.
    focusOnShow: false
  })
  // Floating, the panel owns the width; the column keeps only the docked activity bar.
  const applyRenderedSize = useMemo(
    () =>
      floating
        ? (container: HTMLElement, size: number) => {
            container.style.width = ''
            if (panelRef.current) {
              panelRef.current.style.width = `${size}px`
            }
          }
        : undefined,
    [floating]
  )

  const lip = floating ? (
    <div
      aria-hidden
      data-edge-lip=""
      // Fixed: the shell frame insets this column from the window edge. Below the header row, so it never sits on the
      // Windows window controls or the titlebar drag region.
      ref={lipRef}
      className="fixed top-(--app-header-height) right-0 bottom-0 z-50 w-1.5"
      {...lipHandlers}
    />
  ) : null

  const panelProps: React.HTMLAttributes<HTMLDivElement> & {
    ref: React.RefObject<HTMLDivElement | null>
    'data-right-sidebar-auto-hide'?: string
    'data-paints-over-native-views'?: string
  } = {
    ref: panelRef,
    'data-right-sidebar-auto-hide': floating ? (peeking ? 'peeking' : 'hidden') : undefined,
    // The browser pane's docked DevTools is a native view that would otherwise paint over the floating panel.
    'data-paints-over-native-views': floating ? '' : undefined,
    className: cn(
      'group/edge-panel',
      floating
        ? // Rounds the panel's own clipped column; the frame stays unclipped for the resize handle and pin pill.
          'absolute bottom-1.5 z-40 flex rounded-xl shadow-floating [&>[data-right-sidebar-panel-column]]:rounded-xl [&>[data-right-sidebar-panel-column]]:border [&>[data-right-sidebar-panel-column]]:border-sidebar-border transition-transform duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none'
        : 'contents'
    ),
    style: floating
      ? {
          top: 'calc(var(--app-header-height) + 6px)',
          right: 'calc(100% + 6px)',
          // Why no transform at rest: it would become the containing block for the panel's fixed layers.
          transform: peeking ? undefined : `translateX(calc(100% + ${activityBarWidth + 22}px))`
        }
      : undefined,
    onKeyDown,
    ...panelHandlers
  }

  const pinHandle = (
    <EdgePinHandle
      side="right"
      autoHide={floating}
      label={
        floating
          ? t('rightSidebar.autoHide.keepOpen', 'Keep sidebar open')
          : t('rightSidebar.autoHide.hide', 'Hide sidebar automatically')
      }
      onToggle={() => setEdgeAutoHide('right', !floating, 'pin_handle')}
    />
  )

  return { floating, peeking, lip, pinHandle, panelProps, activityBarRef, applyRenderedSize }
}
