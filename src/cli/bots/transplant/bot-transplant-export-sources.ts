import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { backup as Backup, DatabaseSync } from 'node:sqlite'
import { copyPath } from '../../../shared/copy-path'
import {
  type BOT_TRANSPLANT_PROFILE_DOMAINS,
  botTransplantRows,
  isBotTransplantRow,
  type BotTransplantRow as Json
} from '../../../shared/bots/transplant/bot-transplant-bundle'

export class BotTransplantExportError extends Error {}

type NodeSqlite = { DatabaseSync: typeof DatabaseSync; backup: typeof Backup }

// Loaded at run time, as SyncDatabase does: the orcad bundle carries this CLI and must not import it.
function nodeSqlite(): NodeSqlite {
  const sqlite: unknown = process.getBuiltinModule?.('node:sqlite')
  if (!isNodeSqlite(sqlite)) {
    throw new BotTransplantExportError(
      'This runtime has no node:sqlite; run the export from Orca’s CLI.'
    )
  }
  return sqlite
}

function isNodeSqlite(value: unknown): value is NodeSqlite {
  return (
    typeof value === 'object' &&
    value !== null &&
    'DatabaseSync' in value &&
    typeof value.DatabaseSync === 'function' &&
    'backup' in value &&
    typeof value.backup === 'function'
  )
}

export function readActiveProfileId(userData: string): string {
  try {
    const index: unknown = JSON.parse(
      readFileSync(join(userData, 'orca-profile-index.json'), 'utf8')
    )
    if (
      isBotTransplantRow(index) &&
      typeof index.activeProfileId === 'string' &&
      /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(index.activeProfileId)
    ) {
      return index.activeProfileId
    }
  } catch {
    // No index: a profile that never had a second profile uses the default id.
  }
  return 'local-default'
}

/** A consistent copy: an online backup of a live database, or the file of one nothing has open. */
export async function snapshotDatabase(source: string, target: string): Promise<DatabaseSync> {
  if (!existsSync(source)) {
    throw new BotTransplantExportError(`${source} is missing; is this an Orca profile folder?`)
  }
  if (existsSync(`${source}-wal`)) {
    const sqlite = nodeSqlite()
    const live = new sqlite.DatabaseSync(source, { readOnly: true, timeout: 5_000 })
    try {
      await sqlite.backup(live, target)
    } finally {
      live.close()
    }
  } else {
    // No -wal: nothing has it open in WAL mode. A read-only open would create the -wal and -shm here.
    await copyPath(source, target, { errorOnExist: true, force: false })
  }
  return new (nodeSqlite().DatabaseSync)(target, { readOnly: true })
}

type ProfileDomain = (typeof BOT_TRANSPLANT_PROFILE_DOMAINS)[number]

export function readProfileDocuments(db: DatabaseSync): {
  documents: Record<ProfileDomain, Json[]>
  versions: Record<string, number>
} {
  const versions: Record<string, number> = {}
  const statement = db.prepare(
    'SELECT payload, domain_version AS version FROM profile_state_documents WHERE domain = ?'
  )
  const read = (domain: ProfileDomain): Json[] => {
    const row: unknown = statement.get(domain)
    if (!isBotTransplantRow(row) || typeof row.payload !== 'string') {
      versions[domain] = 0
      return []
    }
    const value: unknown = JSON.parse(row.payload)
    if (!Array.isArray(value)) {
      throw new BotTransplantExportError(
        `profile-state ${domain} is not a list; this Orca is not supported.`
      )
    }
    versions[domain] = Number(row.version)
    return botTransplantRows(value)
  }
  const documents = {
    bots: read('bots'),
    folderWorkspaces: read('folderWorkspaces'),
    projectGroups: read('projectGroups'),
    repos: read('repos'),
    automations: read('automations')
  } satisfies Record<ProfileDomain, Json[]>
  return { documents, versions }
}

export function pickBot(bots: readonly Json[], wanted: string): Json {
  const byId = bots.find((bot) => bot.id === wanted)
  if (byId) {
    return byId
  }
  const byName = bots.filter(
    (bot) => typeof bot.name === 'string' && bot.name.toLowerCase() === wanted.toLowerCase()
  )
  if (byName.length === 1) {
    return byName[0]
  }
  const names = bots.map((bot) => String(bot.name)).join(', ')
  throw new BotTransplantExportError(
    byName.length > 1
      ? `More than one bot is named ${wanted}; pass its id.`
      : `No bot ${wanted} in this profile. Bots: ${names || 'none'}.`
  )
}

export function hasTable(db: DatabaseSync, name: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)
  )
}

export function readUserVersion(db: DatabaseSync): number {
  const row: unknown = db.prepare('PRAGMA user_version').get()
  return isBotTransplantRow(row) ? Number(row.user_version) : 0
}

export function readWriteFloor(db: DatabaseSync): number | null {
  if (!hasTable(db, 'schema_meta')) {
    return null
  }
  const row: unknown = db.prepare("SELECT value FROM schema_meta WHERE key = 'write_floor'").get()
  return isBotTransplantRow(row) ? Number(row.value) : null
}

export function readBotSlice(file: string, botId: string): Json | null {
  if (!existsSync(file)) {
    return null
  }
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
  const bots = isBotTransplantRow(parsed) ? parsed.bots : undefined
  return isBotTransplantRow(bots) && botId in bots ? { bots: { [botId]: bots[botId] } } : null
}
