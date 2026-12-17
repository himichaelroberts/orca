import type { BotTransplantItemTable } from './bot-transplant-bundle'

export type BotItemsTransplantResult = {
  written: boolean
  counts: Record<BotTransplantItemTable, number>
  clashes: { uids: number; numbers: number; eventIds: number; prWatches: number }
  /** Columns a bundle row has that this profile's table lacks: a newer source schema. */
  unknownColumns: string[]
  newestNumberAfter: number
}

/** What `bots.transplant.import` did, or with `dryRun` would do. */
export type BotTransplantReport = {
  dryRun: boolean
  imported: boolean
  bot: { id: string; name: string; folder: string; homePath: string; paused: true }
  blockers: string[]
  /** Things the owner redoes by hand after the import. */
  todo: string[]
  remap: { paths: { from: string; to: string }[]; sessions: { from: string; to: string }[] }
  items: BotItemsTransplantResult
  work: { count: number; clashes: number }
  automations: { id: string; name: string; enabled: false }[]
}
