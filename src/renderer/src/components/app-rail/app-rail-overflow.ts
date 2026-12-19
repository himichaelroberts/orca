/** One rail button (28px) plus its 14px gap; two groups with 28px between them use exactly one slot per button. */
export const APP_RAIL_SLOT_PX = 42

/** Whole slots that fit in the toolbar's content height (padding already excluded). */
export function appRailSlotCapacity(contentHeightPx: number): number {
  return Math.max(0, Math.floor(contentHeightPx / APP_RAIL_SLOT_PX))
}

export type AppRailPartition = {
  /** Destinations kept on the rail, from the top; the rest go into More in order. */
  shownDestinations: number
  /** Bot avatars kept on the rail, from the top; the rest go into More after folded destinations. */
  shownBots: number
  /** The "…" slot is More (folded items plus Customize) rather than Customize alone. */
  more: boolean
}

/** The bots group's divider and spacing above its avatars, budgeted as one slot. */
const BOTS_DIVIDER_SLOTS = 1

/**
 * Fit Workspaces, the destinations, the "…" slot, the bot avatars and the account button into `capacity` slots. The
 * "…" slot is Customize when everything fits; otherwise it becomes More (which also holds Customize). Bots fold into
 * it first, from the bottom, then destinations from the bottom of the top group up. Workspaces, "…" and the account
 * button always stay (the floor); the account button never folds, and the rail never scrolls.
 */
export function partitionAppRail(
  destinationCount: number,
  capacity: number,
  botCount = 0
): AppRailPartition {
  const floor = 1 + 1 + 1
  const botSlots = botCount > 0 ? botCount + BOTS_DIVIDER_SLOTS : 0
  if (floor + destinationCount + botSlots <= capacity) {
    return { shownDestinations: destinationCount, shownBots: botCount, more: false }
  }
  // Something folds, so "…" is More; bots give up their room before any destination does.
  const roomForBots = capacity - floor - destinationCount - BOTS_DIVIDER_SLOTS
  if (botCount > 0 && roomForBots > 0) {
    return { shownDestinations: destinationCount, shownBots: roomForBots, more: true }
  }
  const shownDestinations = Math.min(destinationCount, Math.max(0, capacity - floor))
  // Nothing folded (no destinations or bots to fold) keeps the slot as Customize.
  return {
    shownDestinations,
    shownBots: 0,
    more: shownDestinations < destinationCount || botCount > 0
  }
}
