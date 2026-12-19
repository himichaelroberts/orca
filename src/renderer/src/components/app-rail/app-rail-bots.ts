import type { Bot } from '../../../../shared/bot-types'

/** One bot avatar on the rail: its list key and the facts its badges draw. */
export type RailBot = {
  key: string
  bot: Bot
  attention: boolean
  working: boolean
  unread: boolean
  /** Its paired server is offline or connecting: the avatar shows the down mark. */
  hostDown: boolean
}

export const NO_RAIL_BOTS: readonly RailBot[] = []

export type AppRailBotItemId = `bot:${string}`

export function railBotItemId(key: string): AppRailBotItemId {
  return `bot:${key}`
}

/** Hover intent before an avatar's card opens, and the faster swap once one is open (item 455, option E). */
export const RAIL_BOT_CARD_OPEN_DELAY_MS = 1200
export const RAIL_BOT_CARD_SWAP_DELAY_MS = 150
/** Grace after the pointer leaves the avatar or its card, so crossing the gap between them keeps it open. */
export const RAIL_BOT_CARD_CLOSE_DELAY_MS = 300

/** Keeps the previous list when nothing the rail draws changed, so bot store churn does not re-render the rail. */
export function sameRailBots(a: readonly RailBot[], b: readonly RailBot[]): boolean {
  return (
    a.length === b.length &&
    a.every((row, index) => {
      const other = b[index]!
      return (
        row.key === other.key &&
        row.bot === other.bot &&
        row.attention === other.attention &&
        row.working === other.working &&
        row.unread === other.unread &&
        row.hostDown === other.hostDown
      )
    })
  )
}
