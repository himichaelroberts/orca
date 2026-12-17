import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import * as VisuallyHidden from 'radix-ui/visually-hidden'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { openGitHubWorkItemComposer } from '@/lib/work-items/github/github-work-item-composer'
import { cn } from '@/lib/class-names'
import { showUnresolvedPullRequestToast } from '@/lib/work-items/github/pull-request-deep-link-open'
import {
  closePullRequestSlideOut,
  openPullRequestSlideOutFullPage,
  usePullRequestSlideOut
} from './pull-request-slide-out-store'
import { clampSlideOutWidth, defaultSlideOutWidth } from './pull-request-slide-out-width'

const PullRequestPage = lazy(() => import('../page/surface'))

// Kept for the session so a reopened panel comes back at the width it was dragged to.
let sessionWidth: number | null = null

function useSlideOutWidth(): {
  width: number
  resizing: boolean
  onResizeStart: React.PointerEventHandler<HTMLDivElement>
} {
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth)
  const [dragged, setDragged] = useState(sessionWidth)
  const [resizing, setResizing] = useState(false)
  useEffect(() => {
    const onResize = (): void => setWindowWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const onResizeStart = useCallback<React.PointerEventHandler<HTMLDivElement>>((event) => {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    setResizing(true)
    const onMove = (move: PointerEvent): void => {
      sessionWidth = clampSlideOutWidth(window.innerWidth - move.clientX, window.innerWidth)
      setDragged(sessionWidth)
    }
    const onEnd = (): void => {
      setResizing(false)
      handle.removeEventListener('pointermove', onMove)
      handle.removeEventListener('pointerup', onEnd)
      handle.removeEventListener('pointercancel', onEnd)
    }
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('pointerup', onEnd)
    handle.addEventListener('pointercancel', onEnd)
  }, [])
  // Until dragged, the default follows the window, so maximising after startup still gives half.
  const width = clampSlideOutWidth(dragged ?? defaultSlideOutWidth(windowWidth), windowWidth)
  return { width, resizing, onResizeStart }
}

/** The PR slide-out over whatever view is current; chat links open it instead of leaving the chat. */
export function PullRequestSlideOutHost(): React.JSX.Element | null {
  const t = useTranslate()
  const open = usePullRequestSlideOut()
  const { width, resizing, onResizeStart } = useSlideOutWidth()
  const activeView = useAppStore((s) => s.activeView)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const shownFor = useRef({ activeView, activeWorktreeId })
  const contentRef = useRef<HTMLDivElement>(null)
  // Resume workspace and other in-panel navigation move the app underneath; the panel goes with it.
  useEffect(() => {
    const previous = shownFor.current
    shownFor.current = { activeView, activeWorktreeId }
    if (previous.activeView !== activeView || previous.activeWorktreeId !== activeWorktreeId) {
      closePullRequestSlideOut()
    }
  }, [activeView, activeWorktreeId])

  return (
    <Sheet open={open !== null} onOpenChange={(next) => !next && closePullRequestSlideOut()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="sm:max-w-none"
        style={{ width }}
        ref={contentRef}
        // Focus the panel itself: off the header's first tooltip trigger, and off the chat behind it, so Esc reaches only the panel.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          contentRef.current?.focus({ preventScroll: true })
        }}
        // A toast's own buttons (Undo, Open on GitHub) are not a click outside.
        onPointerDownOutside={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('[data-sonner-toast]') !== null
          ) {
            event.preventDefault()
          }
        }}
      >
        <VisuallyHidden.Root asChild>
          <SheetTitle>
            {open
              ? `${open.link.owner}/${open.link.repo}#${open.link.number}`
              : t('pullRequestSlideOut.title', 'Pull request')}
          </SheetTitle>
        </VisuallyHidden.Root>
        <VisuallyHidden.Root asChild>
          <SheetDescription>
            {t(
              'pullRequestSlideOut.description',
              'Review this pull request without leaving the chat.'
            )}
          </SheetDescription>
        </VisuallyHidden.Root>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('pullRequestSlideOut.resize', 'Resize pull request panel')}
          className={cn(
            'group absolute inset-y-0 -left-1.5 z-10 flex w-3 cursor-col-resize justify-center',
            resizing && 'bg-ring/10'
          )}
          onPointerDown={onResizeStart}
        >
          <div
            className={cn(
              'h-full w-px transition-colors group-hover:bg-ring/50',
              resizing && 'bg-ring'
            )}
          />
        </div>
        {open ? (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <LoadingSpinner />
              </div>
            }
          >
            <PullRequestPage
              workItem={open.workItem}
              initialTab={open.link.tab}
              repoPath={open.repo.path}
              repoId={open.repo.id}
              sourceContext={open.sourceContext}
              backLabel={t('pullRequestSlideOut.close', 'Close')}
              panel={{
                onOpenFullPage: () => {
                  if (!openPullRequestSlideOutFullPage(useAppStore.getState())) {
                    showUnresolvedPullRequestToast(open.link)
                  }
                }
              }}
              onUse={(item) => {
                closePullRequestSlideOut()
                openGitHubWorkItemComposer(useAppStore.getState(), item)
              }}
              onClose={closePullRequestSlideOut}
            />
          </Suspense>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
