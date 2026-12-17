// A bot transplant bundle: one bot's state from one Orca profile, read offline, for import into another.
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const BOT_TRANSPLANT_FORMAT = 'orca-bot-transplant'
export const BOT_TRANSPLANT_FORMAT_VERSION = 1
export const BOT_TRANSPLANT_MANIFEST = 'manifest.json'

/** Bundle-relative folders and files. Row files hold JSON arrays of SQLite rows, column name to value. */
export const BOT_TRANSPLANT_PATHS = {
  bot: 'profile-state/bot.json',
  folderWorkspace: 'profile-state/folder-workspace.json',
  projectGroup: 'profile-state/project-group.json',
  repo: 'profile-state/repo.json',
  automations: 'profile-state/automations.json',
  botItems: 'bot-items',
  botWork: 'bot-work/bot_work.json',
  lookAround: 'stores/look-around.json',
  memoryHistory: 'stores/memory-history.json',
  memorySalvage: 'stores/memory-salvage.json',
  linkedSkills: 'linked-skills',
  home: 'home',
  claudeTranscripts: 'transcripts/claude',
  codexTranscripts: 'transcripts/codex',
  files: 'files'
} as const

/** Item tables carried row for row; `active_item_links` is rebuilt by the target's own triggers.
 *  The last four feed an item's time breakdown; a profile that predates it has none of them. */
export const BOT_TRANSPLANT_ITEM_TABLES = [
  'items',
  'item_events',
  'item_links',
  'item_waiting_asks',
  'open_chat_items',
  'bot_pr_watches',
  'item_worker_runs',
  'item_bot_turns',
  'item_chat_names',
  'host_offline_gaps'
] as const
export type BotTransplantItemTable = (typeof BOT_TRANSPLANT_ITEM_TABLES)[number]

/** Profile folders whose files item text may cite by absolute path; cited files travel under `files/`. */
export const BOT_TRANSPLANT_CITED_FOLDERS = [
  'agent-session-attachments',
  'native-chat-pastes',
  'chat-scratch'
] as const

/** profile-state domains the bundle reads; import refuses a domain version it does not know. */
export const BOT_TRANSPLANT_PROFILE_DOMAINS = [
  'bots',
  'folderWorkspaces',
  'projectGroups',
  'repos',
  'automations'
] as const

const SessionSchema = lazyZodSchema(() =>
  z.object({
    sessionId: z.string().min(1),
    provider: z.string().min(1),
    /** Claude session id or Codex thread id: what adoption resumes. Null when the chat never started. */
    nativeId: z.string().min(1).nullable(),
    title: z.string().nullable(),
    /** Open as a tab in the source; import adopts only these unless told otherwise. */
    tabbed: z.boolean(),
    launchDirectory: z.string().nullable(),
    /** Bundle-relative transcript copy, when the export found one. */
    transcript: z.string().nullable()
  })
)
export type BotTransplantSession = z.infer<typeof SessionSchema>

export const BotTransplantManifestSchema = lazyZodSchema(() =>
  z.object({
    format: z.literal(BOT_TRANSPLANT_FORMAT),
    formatVersion: z.literal(BOT_TRANSPLANT_FORMAT_VERSION),
    createdAt: z.number().int(),
    source: z.object({
      userDataPath: z.string().min(1),
      profileId: z.string().min(1),
      /** The bot's home folder in the source, as its folder workspace names it. */
      homePath: z.string().min(1)
    }),
    schemas: z.object({
      botItems: z.object({
        userVersion: z.number().int(),
        writeFloor: z.number().int().nullable()
      }),
      botWork: z.object({ userVersion: z.number().int() }),
      profileStateDomains: z.record(z.string(), z.number().int())
    }),
    bot: z.object({ id: z.string().min(1), name: z.string().min(1), agent: z.string().nullable() }),
    sessions: z.array(SessionSchema),
    counts: z.record(z.string(), z.number().int().nonnegative()),
    files: z.array(
      z.object({
        path: z.string().min(1),
        sha256: z.string().regex(/^[0-9a-f]{64}$/),
        bytes: z.number().int()
      })
    ),
    /** Symlinks kept as links, with their targets as the source had them. */
    symlinks: z.array(z.object({ path: z.string().min(1), target: z.string() }))
  })
)
export type BotTransplantManifest = z.infer<typeof BotTransplantManifestSchema>

/** A bundle-relative path that cannot climb out of the bundle. */
export function isSafeBundlePath(path: string): boolean {
  if (path.length === 0 || path.startsWith('/') || path.includes('\\') || /^[A-Za-z]:/.test(path)) {
    return false
  }
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
}

export type BotTransplantRow = Record<string, unknown>

export function isBotTransplantRow(value: unknown): value is BotTransplantRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The records in a parsed JSON list or SQLite result; anything else is dropped. */
export function botTransplantRows(value: unknown): BotTransplantRow[] {
  return Array.isArray(value) ? value.filter(isBotTransplantRow) : []
}
