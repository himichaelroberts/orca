import React, { Suspense, useCallback, useState } from 'react'
import { useAppStore } from '@/store'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import { NO_RAIL_BOTS, sameRailBots, type RailBot } from './app-rail-bots'
import type { AppRailItemId } from './AppRailButton'

// Lazy: the bot catalog and avatars stay out of the rail's own chunk.
const LazyAppRailBotsData = lazyWithRetry(() => import('./AppRailBotsData'), {
  reloadKey: 'app-rail-bots-data'
})
const LazyAppRailBotsGroup = lazyWithRetry(() => import('./AppRailBotsGroup'), {
  reloadKey: 'app-rail-bots-group'
})

/** The bots the rail shows as avatars, in the Bots section's order, and the (render-nothing) reader that feeds them. */
export function useAppRailBots(): { bots: readonly RailBot[]; reader: React.ReactNode } {
  const botsEnabled = useAppStore(selectBotsEnabled)
  const [loaded, setLoaded] = useState<readonly RailBot[]>(NO_RAIL_BOTS)
  const update = useCallback((next: readonly RailBot[]) => {
    setLoaded((prev) => (sameRailBots(prev, next) ? prev : next))
  }, [])
  return {
    bots: botsEnabled ? loaded : NO_RAIL_BOTS,
    reader: botsEnabled ? (
      <Suspense fallback={null}>
        <LazyAppRailBotsData onChange={update} />
      </Suspense>
    ) : null
  }
}

export function AppRailBots({
  bots,
  tabStopItem
}: {
  bots: readonly RailBot[]
  tabStopItem: AppRailItemId
}): React.JSX.Element | null {
  return bots.length > 0 ? (
    <Suspense fallback={null}>
      <LazyAppRailBotsGroup bots={bots} tabStopItem={tabStopItem} />
    </Suspense>
  ) : null
}
