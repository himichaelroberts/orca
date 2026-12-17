// Reads one bot out of an Orca profile into a transplant bundle. Every source is opened read-only, and
// databases are read from online backups, so the source app may keep running.
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import {
  BOT_TRANSPLANT_FORMAT,
  BOT_TRANSPLANT_FORMAT_VERSION,
  BOT_TRANSPLANT_ITEM_TABLES,
  BOT_TRANSPLANT_MANIFEST,
  BOT_TRANSPLANT_PATHS as P,
  botTransplantRows,
  isBotTransplantRow,
  type BotTransplantItemTable,
  type BotTransplantManifest,
  type BotTransplantRow
} from '../../../shared/bots/transplant/bot-transplant-bundle'
import {
  BotTransplantExportError,
  hasTable,
  pickBot,
  readActiveProfileId,
  readBotSlice,
  readProfileDocuments,
  readUserVersion,
  readWriteFloor,
  snapshotDatabase
} from './bot-transplant-export-sources'
import { exportSessions } from './bot-transplant-export-sessions'
import { copyCitedFiles, copyTree, inventory, isInside } from './bot-transplant-export-files'

export { BotTransplantExportError } from './bot-transplant-export-sources'

export type BotTransplantExportInput = {
  fromUserDataPath: string
  /** Bot name (any case) or id. */
  bot: string
  outPath: string
  profileId?: string
  claudeProjectsDirs: readonly string[]
  codexSessionsDirs: readonly string[]
  now?: () => number
}

type Row = BotTransplantRow

const ITEM_ROWS: Record<BotTransplantItemTable, string> = {
  items: 'SELECT * FROM items WHERE owner_bot_id = ? ORDER BY number',
  item_events:
    'SELECT e.* FROM item_events e JOIN items i ON i.uid = e.item_uid WHERE i.owner_bot_id = ? ORDER BY e.id',
  item_links:
    'SELECT l.* FROM item_links l JOIN items i ON i.uid = l.item_uid WHERE i.owner_bot_id = ? ORDER BY l.added_event',
  item_waiting_asks:
    'SELECT w.* FROM item_waiting_asks w JOIN items i ON i.uid = w.item_uid WHERE i.owner_bot_id = ?',
  open_chat_items: 'SELECT * FROM open_chat_items WHERE owner_bot_id = ?',
  bot_pr_watches: 'SELECT * FROM bot_pr_watches WHERE bot_id = ?',
  item_worker_runs:
    'SELECT r.* FROM item_worker_runs r JOIN items i ON i.uid = r.item_uid WHERE i.owner_bot_id = ?',
  item_bot_turns:
    'SELECT t.* FROM item_bot_turns t JOIN items i ON i.uid = t.item_uid WHERE i.owner_bot_id = ?',
  // Names of the chats the bot's items name, which a deleted chat's Stats row falls back to.
  item_chat_names: `SELECT * FROM item_chat_names WHERE chat_id IN (
      SELECT chat_id FROM items WHERE owner_bot_id = ?1
      UNION SELECT json_extract(e.actor, '$.chatId') FROM item_events e
        JOIN items i ON i.uid = e.item_uid WHERE i.owner_bot_id = ?1)`,
  // This host's sleeps since the bot's first item: the same machine, so its items' time stays right.
  host_offline_gaps: `SELECT * FROM host_offline_gaps
    WHERE ended_at > (SELECT MIN(created_at) FROM items WHERE owner_bot_id = ?) ORDER BY started_at`
}

export async function exportBotTransplantBundle(
  input: BotTransplantExportInput
): Promise<BotTransplantManifest> {
  const userData = resolve(input.fromUserDataPath)
  const out = resolve(input.outPath)
  if (existsSync(out)) {
    throw new BotTransplantExportError(`${out} already exists. Choose a new --out folder.`)
  }
  if (isInside(out, userData)) {
    throw new BotTransplantExportError('--out must be outside the source profile.')
  }
  const profileId = input.profileId ?? readActiveProfileId(userData)
  const staging = `${out}.partial`
  await rm(staging, { recursive: true, force: true })
  const snapshot = await mkdtemp(join(tmpdir(), 'orca-bot-transplant-'))
  try {
    await mkdir(staging, { recursive: true })
    const manifest = await exportInto({ ...input, userData, profileId, out, staging, snapshot })
    await rename(staging, out)
    return manifest
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    throw error
  } finally {
    await rm(snapshot, { recursive: true, force: true })
  }
}

async function exportInto(
  input: BotTransplantExportInput & {
    userData: string
    profileId: string
    out: string
    staging: string
    snapshot: string
  }
): Promise<BotTransplantManifest> {
  const { userData, staging, snapshot } = input
  const write = async (path: string, value: unknown) => {
    await mkdir(dirname(join(staging, path)), { recursive: true })
    await writeFile(join(staging, path), `${JSON.stringify(value, null, 2)}\n`)
  }

  const profileDb = await snapshotDatabase(
    join(userData, 'profiles', input.profileId, 'profile-state.db'),
    join(snapshot, 'profile-state.db')
  )
  const { documents, versions } = readProfileDocuments(profileDb)
  profileDb.close()

  const bot = pickBot(documents.bots, input.bot)
  const botId = String(bot.id)
  const workspace = documents.folderWorkspaces.find((entry) => entry.id === bot.folderWorkspaceId)
  if (!workspace || typeof workspace.folderPath !== 'string' || !isAbsolute(workspace.folderPath)) {
    throw new BotTransplantExportError(`${String(bot.name)} has no home folder workspace.`)
  }
  const homePath = workspace.folderPath
  if (isInside(input.out, homePath)) {
    throw new BotTransplantExportError("--out must be outside the bot's home folder.")
  }
  const workspaceId = `folder:${String(workspace.id)}`
  const projectId = typeof bot.projectId === 'string' ? bot.projectId : null
  await write(P.bot, bot)
  await write(P.folderWorkspace, workspace)
  await write(
    P.projectGroup,
    documents.projectGroups.find((entry) => entry.id === workspace.projectGroupId) ?? null
  )
  await write(
    P.repo,
    documents.repos.find((repo) => projectId === `repo:${String(repo.id)}`) ?? null
  )
  const automations = documents.automations.filter(
    (automation) =>
      (isBotTransplantRow(automation.bot) && automation.bot.botId === botId) ||
      automation.workspaceId === workspaceId
  )
  await write(P.automations, automations)

  const itemsDb = await snapshotDatabase(
    join(userData, 'bot-items.sqlite'),
    join(snapshot, 'bot-items.sqlite')
  )
  // Some tables are made on first use; a profile that never used one has no rows for it.
  const readItemRows = (table: BotTransplantItemTable): Row[] =>
    hasTable(itemsDb, table) ? botTransplantRows(itemsDb.prepare(ITEM_ROWS[table]).all(botId)) : []
  const itemRows: Record<BotTransplantItemTable, Row[]> = {
    items: readItemRows('items'),
    item_events: readItemRows('item_events'),
    item_links: readItemRows('item_links'),
    item_waiting_asks: readItemRows('item_waiting_asks'),
    open_chat_items: readItemRows('open_chat_items'),
    bot_pr_watches: readItemRows('bot_pr_watches'),
    item_worker_runs: readItemRows('item_worker_runs'),
    item_bot_turns: readItemRows('item_bot_turns'),
    item_chat_names: readItemRows('item_chat_names'),
    host_offline_gaps: readItemRows('host_offline_gaps')
  }
  for (const table of BOT_TRANSPLANT_ITEM_TABLES) {
    await write(`${P.botItems}/${table}.json`, itemRows[table])
  }
  const botItems = {
    userVersion: readUserVersion(itemsDb),
    writeFloor: readWriteFloor(itemsDb)
  }
  itemsDb.close()

  const workDb = await snapshotDatabase(
    join(userData, 'bot-work.sqlite'),
    join(snapshot, 'bot-work.sqlite')
  )
  const workRows = botTransplantRows(
    workDb.prepare('SELECT * FROM bot_work WHERE bot_id = ? ORDER BY created_at').all(botId)
  )
  const botWork = { userVersion: readUserVersion(workDb) }
  workDb.close()
  await write(P.botWork, workRows)

  await write(P.lookAround, readBotSlice(join(userData, 'bot-look-around.json'), botId))
  await write(P.memorySalvage, readBotSlice(join(userData, 'bot-memory-salvage.json'), botId))
  const historyFile = join(userData, 'bot-memory-history', `${botId}.json`)
  await write(
    P.memoryHistory,
    existsSync(historyFile) ? JSON.parse(readFileSync(historyFile, 'utf8')) : null
  )
  await copyTree(join(userData, 'bot-linked-skills', botId), join(staging, P.linkedSkills))
  await copyTree(homePath, join(staging, P.home))

  const sessions = await exportSessions({ ...input, homePath, workspaceId })
  const fileCount = await copyCitedFiles(userData, staging, [
    ...itemRows.items,
    ...itemRows.item_events
  ])

  const { files, symlinks } = await inventory(staging)
  const manifest: BotTransplantManifest = {
    format: BOT_TRANSPLANT_FORMAT,
    formatVersion: BOT_TRANSPLANT_FORMAT_VERSION,
    createdAt: (input.now ?? Date.now)(),
    source: { userDataPath: userData, profileId: input.profileId, homePath },
    schemas: { botItems, botWork, profileStateDomains: versions },
    bot: {
      id: botId,
      name: String(bot.name),
      agent: typeof bot.agent === 'string' ? bot.agent : null
    },
    sessions,
    counts: {
      ...Object.fromEntries(
        BOT_TRANSPLANT_ITEM_TABLES.map((table) => [table, itemRows[table].length])
      ),
      bot_work: workRows.length,
      automations: automations.length,
      sessions: sessions.length,
      transcripts: sessions.filter((session) => session.transcript).length,
      citedFiles: fileCount
    },
    files,
    symlinks
  }
  await writeFile(join(staging, BOT_TRANSPLANT_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`)
  return manifest
}
