import React, { useCallback, useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import {
  selectAppRailAutoHide,
  selectLeftSidebarAutoHide,
  selectLeftSidebarFloatLeft,
  selectRailPageHidesWorkspaceList
} from '@/components/app-rail/app-rail-layout'
import { useEdgeAutoHide } from '@/components/edge-auto-hide/use-edge-auto-hide'
import { edgeCompanion } from '@/components/edge-auto-hide/edge-companions'
import { useEdgeHoldOpen } from '@/components/edge-auto-hide/edge-hold-registry'
import { useEdgeSummon } from '@/components/edge-auto-hide/use-edge-summon'
import { useHoldWhilePressedInside } from '@/components/edge-auto-hide/use-hold-while-pressed-inside'
import { EdgePinHandle } from '@/components/edge-auto-hide/EdgePinHandle'
import { useTranslate } from '@/i18n/use-translate'

/** A sidebar covers far more of the page than the rail, so it waits for a firmer rest at the edge than the rail's 90 ms. */
export const LEFT_SIDEBAR_PEEK_INTENT_MS = 200

const railHovered = (): boolean => edgeCompanion('rail')?.element()?.matches(':hover') === true
const railElement = (): HTMLElement | null => edgeCompanion('rail')?.element() ?? null
const RAIL_BESIDE_DOCKED = { element: railElement }
const RAIL_BESIDE_FLOATING = { element: railElement, reveal: () => edgeCompanion('rail')?.reveal() }

/**
 * The workspace list, docked as a column or, with auto-hide on, floating over the content from the left edge: a rest
 * of 200 ms on the outermost 6 px brings it out, and nothing reflows, so no terminal resizes.
 * Why one element in both modes: turning auto-hide on from the list's own pill must not remount the list.
 */
export function LeftSidebarAutoHideFrame({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const autoHide = useAppStore(selectLeftSidebarAutoHide)
  const railAutoHide = useAppStore(selectAppRailAutoHide)
  const left = useAppStore(selectLeftSidebarFloatLeft)
  const hiddenByRailPage = useAppStore(selectRailPageHidesWorkspaceList)
  const setLeftSidebarPeeking = useAppStore((s) => s.setLeftSidebarPeeking)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const enabled = autoHide && !hiddenByRailPage
  const { peeking, lipHandlers, panelHandlers, reveal, dismiss } = useEdgeAutoHide({
    panelId: 'leftSidebar',
    enabled,
    panelRef,
    intentMs: LEFT_SIDEBAR_PEEK_INTENT_MS,
    alsoInside: railHovered,
    // Row context menus, dialogs and the board and dashboard sheets carry no aria-expanded on the list.
    holdWhileOverlayOpen: true
  })
  useLayoutEffect(() => {
    setLeftSidebarPeeking(peeking)
  }, [peeking, setLeftSidebarPeeking])
  // The rail and list are one unit: the rail stays out beside a floating list.
  useEdgeHoldOpen('rail', peeking && railAutoHide)
  useHoldWhilePressedInside('leftSidebar', panelRef, peeking)
  const request = useAppStore((s) => s.leftSidebarPeekRequest)
  const onPanelKeyDown = useEdgeSummon({
    panelId: 'leftSidebar',
    request,
    enabled,
    peeking,
    panelRef,
    reveal,
    dismiss,
    companion: railAutoHide ? RAIL_BESIDE_FLOATING : RAIL_BESIDE_DOCKED,
    focusOnShow: true
  })

  // One lip for the edge: it drives the floating rail's 90 ms intent and the list's 200 ms one together.
  const forwardToRail = useCallback(
    (event: React.PointerEvent<HTMLElement>, which: 'onPointerEnter' | 'onPointerLeave') => {
      if (railAutoHide) {
        edgeCompanion('rail')?.lipHandlers()[which]?.(event)
      }
    },
    [railAutoHide]
  )

  return (
    <>
      {enabled ? (
        <div
          aria-hidden
          data-edge-lip=""
          // Above the floating rail (z-45) and its edge bridge, so its slide-in never cancels the list's intent.
          className={cn(
            'absolute top-(--app-header-height) bottom-0 left-0 z-50 w-1.5',
            peeking && 'pointer-events-none'
          )}
          onPointerEnter={(event) => {
            forwardToRail(event, 'onPointerEnter')
            lipHandlers.onPointerEnter?.(event)
          }}
          onPointerLeave={(event) => {
            forwardToRail(event, 'onPointerLeave')
            lipHandlers.onPointerLeave?.(event)
          }}
        />
      ) : null}
      <div
        ref={panelRef}
        data-left-sidebar-auto-hide={autoHide ? (peeking ? 'peeking' : 'hidden') : undefined}
        // A floating list can overlap a browser pane's docked DevTools, a native view that would paint over it.
        data-paints-over-native-views={autoHide ? '' : undefined}
        inert={(autoHide && !peeking) || undefined}
        className={cn(
          'group/edge-panel',
          autoHide
            ? // Rounds and outlines the list's own clipped shell; the frame stays unclipped for the resize handle.
              'absolute bottom-1.5 z-40 flex rounded-xl shadow-floating transition-transform duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none [&_[data-sidebar-content-shell]]:rounded-xl [&_[data-sidebar-content-shell]]:border [&_[data-sidebar-content-shell]]:border-worktree-sidebar-border'
            : 'contents'
        )}
        style={
          autoHide
            ? {
                top: 'calc(var(--app-header-height) + 6px)',
                left,
                // Why no transform at rest: it would become the containing block for the list's fixed layers.
                transform: peeking ? undefined : `translateX(calc(-100% - ${left + 16}px))`
              }
            : undefined
        }
        onKeyDown={onPanelKeyDown}
        {...panelHandlers}
      >
        {children}
        <EdgePinHandle
          side="left"
          autoHide={autoHide}
          label={
            autoHide
              ? t('sidebar.autoHide.keepOpen', 'Keep sidebar open')
              : t('sidebar.autoHide.hide', 'Hide sidebar automatically')
          }
          onToggle={() => {
            void useAppStore.getState().updateSettings({ leftSidebarAutoHide: !autoHide })
          }}
        />
      </div>
    </>
  )
}
