// Opens a transplant bundle for import: the manifest must parse, every path must stay inside the bundle,
// and every file must match its recorded hash before anything is written.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import {
  BOT_TRANSPLANT_ITEM_TABLES,
  BOT_TRANSPLANT_MANIFEST,
  BOT_TRANSPLANT_PATHS as P,
  BotTransplantManifestSchema,
  botTransplantRows,
  isBotTransplantRow,
  isSafeBundlePath,
  type BotTransplantItemTable,
  type BotTransplantManifest,
  type BotTransplantRow
} from '../../../shared/bots/transplant/bot-transplant-bundle'

export class BotTransplantImportError extends Error {}

export type BotTransplantBundle = {
  root: string
  manifest: BotTransplantManifest
  bot: BotTransplantRow
  folderWorkspace: BotTransplantRow
  repo: BotTransplantRow | null
  automations: BotTransplantRow[]
  items: Record<BotTransplantItemTable, BotTransplantRow[]>
  work: BotTransplantRow[]
  lookAround: unknown
  memoryHistory: unknown
  memorySalvage: unknown
}

export async function readBotTransplantBundle(path: string): Promise<BotTransplantBundle> {
  const root = resolve(path)
  const manifestText = await readFile(join(root, BOT_TRANSPLANT_MANIFEST), 'utf8').catch(() => {
    throw new BotTransplantImportError(`${root} has no ${BOT_TRANSPLANT_MANIFEST}; is it a bundle?`)
  })
  const parsed = BotTransplantManifestSchema.safeParse(JSON.parse(manifestText))
  if (!parsed.success) {
    throw new BotTransplantImportError(
      `${BOT_TRANSPLANT_MANIFEST} is not a bot transplant manifest this Orca reads.`
    )
  }
  const manifest = parsed.data
  await verifyFiles(root, manifest)
  const json = async (rel: string): Promise<unknown> =>
    JSON.parse(await readFile(join(root, rel), 'utf8'))
  const record = async (rel: string): Promise<BotTransplantRow | null> => {
    const value = await json(rel)
    return isBotTransplantRow(value) ? value : null
  }
  const bot = await record(P.bot)
  const folderWorkspace = await record(P.folderWorkspace)
  if (!bot || !folderWorkspace || bot.id !== manifest.bot.id) {
    throw new BotTransplantImportError('The bundle’s bot record does not match its manifest.')
  }
  const items: Record<BotTransplantItemTable, BotTransplantRow[]> = {
    items: [],
    item_events: [],
    item_links: [],
    item_waiting_asks: [],
    open_chat_items: [],
    bot_pr_watches: [],
    item_worker_runs: [],
    item_bot_turns: [],
    item_chat_names: [],
    host_offline_gaps: []
  }
  // A bundle from before a table was carried lists no file for it.
  const listed = new Set(manifest.files.map((file) => file.path))
  for (const table of BOT_TRANSPLANT_ITEM_TABLES.filter((name) =>
    listed.has(`${P.botItems}/${name}.json`)
  )) {
    items[table] = botTransplantRows(await json(`${P.botItems}/${table}.json`))
  }
  return {
    root,
    manifest,
    bot,
    folderWorkspace,
    repo: await record(P.repo),
    automations: botTransplantRows(await json(P.automations)),
    items,
    work: botTransplantRows(await json(P.botWork)),
    lookAround: await json(P.lookAround),
    memoryHistory: await json(P.memoryHistory),
    memorySalvage: await json(P.memorySalvage)
  }
}

/** Every listed file is present, a regular file, and unchanged; every listed link is a link. */
async function verifyFiles(root: string, manifest: BotTransplantManifest): Promise<void> {
  const unsafe = [...manifest.files, ...manifest.symlinks].find(
    (entry) => !isSafeBundlePath(entry.path)
  )
  if (unsafe) {
    throw new BotTransplantImportError(`The bundle names a path outside itself: ${unsafe.path}`)
  }
  for (const file of manifest.files) {
    const path = join(root, file.path)
    const entry = await lstat(path).catch(() => null)
    if (!entry?.isFile()) {
      throw new BotTransplantImportError(`The bundle is missing ${file.path}.`)
    }
    if ((await sha256(path)) !== file.sha256) {
      throw new BotTransplantImportError(`${file.path} changed since the export.`)
    }
  }
  for (const link of manifest.symlinks) {
    const entry = await lstat(join(root, link.path)).catch(() => null)
    if (!entry?.isSymbolicLink()) {
      throw new BotTransplantImportError(`The bundle is missing the link ${link.path}.`)
    }
  }
}

/** Streamed, so a large transcript never sits whole in memory or blocks one long hash call. */
async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk)
  }
  return hash.digest('hex')
}
