// An item's ETA: the working time its bot says the work still needs, as a low and high bound, from
// when it was set. It rides in event data (a status move's, or an `edited` event's `eta` field), so
// the log keeps every revision and older builds still show the edit.

export type BotItemEta = { lowMs: number; highMs: number }

/** Hosts that take `eta` on `bots.items.set`; older ones drop the field. */
export const BOTS_ITEM_ETA_RUNTIME_CAPABILITY = 'bots.item-eta.v1' as const

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** A sanity bound: an estimate past this is a deadline, which a Waiting item's wait says. */
export const BOT_ITEM_ETA_MAX_MS = 30 * DAY

const UNIT_MS: Record<string, number> = { m: MINUTE, h: HOUR, d: DAY }

function parseDuration(text: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*([mhd])$/i.exec(text.trim())
  if (!match) {
    return null
  }
  const ms = Math.round(Number(match[1]) * UNIT_MS[match[2]!.toLowerCase()]!)
  return ms > 0 ? ms : null
}

/** `1h-2h`, `30m-1h`, `1-2h` (the unit read from the high bound), or one bound (`45m`); `none` is
 *  null (clear). Undefined when the text is not an ETA. */
export function parseBotItemEta(text: string): BotItemEta | null | undefined {
  const trimmed = text.trim().toLowerCase()
  if (trimmed === 'none' || trimmed === 'clear') {
    return null
  }
  const parts = trimmed.split(/\s*(?:-|–|to)\s*/)
  if (parts.length > 2 || parts.some((part) => part === '')) {
    return undefined
  }
  const high = parseDuration(parts.at(-1)!)
  const unit = /[mhd]$/.exec(parts.at(-1)!)?.[0] ?? ''
  const low =
    parts.length === 2
      ? parseDuration(/[mhd]$/.test(parts[0]!) ? parts[0]! : `${parts[0]}${unit}`)
      : high
  if (low === null || high === null || low > high || high > BOT_ITEM_ETA_MAX_MS) {
    return undefined
  }
  return { lowMs: low, highMs: high }
}

/** The ETA an event's data carries: absent when it set none, null when it cleared one. */
export function botItemEtaOfData(data: Record<string, unknown>): BotItemEta | null | undefined {
  if (!('eta' in data)) {
    return undefined
  }
  const eta = data.eta
  if (eta === null) {
    return null
  }
  return typeof eta === 'object' &&
    'lowMs' in eta &&
    'highMs' in eta &&
    typeof eta.lowMs === 'number' &&
    typeof eta.highMs === 'number' &&
    eta.lowMs > 0 &&
    eta.lowMs <= eta.highMs
    ? { lowMs: eta.lowMs, highMs: eta.highMs }
    : undefined
}

/** `42m`, `3h 22m`, `2h`, `1d 4h`: whole minutes, never negative. */
export function formatBotItemDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / MINUTE))
  if (minutes < 60) {
    return `${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours < 24) {
    return rest ? `${hours}h ${rest}m` : `${hours}h`
  }
  const days = Math.floor(hours / 24)
  const restHours = hours % 24
  return restHours ? `${days}d ${restHours}h` : `${days}d`
}

/** `1–2h`, `30m–1h`, `45m`: as a bot would say it. */
export function formatBotItemEta(eta: BotItemEta): string {
  const low = formatBotItemDuration(eta.lowMs)
  const high = formatBotItemDuration(eta.highMs)
  if (low === high) {
    return high
  }
  const whole = /^(\d+)h$/
  const lowHours = whole.exec(low)
  return lowHours && whole.test(high) ? `${lowHours[1]}–${high}` : `${low}–${high}`
}
