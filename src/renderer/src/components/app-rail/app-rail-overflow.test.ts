import { describe, expect, it } from 'vitest'
import { partitionAppRail } from './app-rail-overflow'

describe('partitionAppRail', () => {
  it('fits the rail, folds bots before any destination, and makes "…" More exactly when something folds', () => {
    for (let destinations = 0; destinations <= 6; destinations++) {
      for (let bots = 0; bots <= 6; bots++) {
        for (let capacity = 0; capacity <= 20; capacity++) {
          const partition = partitionAppRail(destinations, capacity, bots)
          const divider = partition.shownBots > 0 ? 1 : 0
          // Workspaces, the shown pages, "…", the shown avatars and their divider, then the account button.
          const rendered = 1 + partition.shownDestinations + 1 + partition.shownBots + divider + 1
          if (capacity >= 3) {
            expect(rendered).toBeLessThanOrEqual(capacity)
          }
          if (partition.shownDestinations < destinations) {
            expect(partition.shownBots).toBe(0)
          }
          const folded = partition.shownDestinations < destinations || partition.shownBots < bots
          expect(partition.more).toBe(folded)
        }
      }
    }
  })

  it('never folds the account button, even when nothing else fits', () => {
    expect(partitionAppRail(5, 3, 2)).toEqual({ shownDestinations: 0, shownBots: 0, more: true })
    expect(partitionAppRail(5, 0)).toEqual({ shownDestinations: 0, shownBots: 0, more: true })
  })
})
