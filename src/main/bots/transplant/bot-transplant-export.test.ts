import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import SyncDatabase from '../../sqlite/sync-database'
import { ensureKeptWaitingAsks } from '../bot-item-waiting-ask-keep'
import { migrateBotItems } from '../bot-items-schema'
import { BotItemsStore } from '../bot-items-store'
import { ensureBotItemTimelineTables } from '../bot-item-timeline-tables'
import { BotWorkStore } from '../bot-work-store'
import {
  BOT_TRANSPLANT_MANIFEST,
  BotTransplantManifestSchema
} from '../../../shared/bots/transplant/bot-transplant-bundle'
import { exportBotTransplantBundle } from '../../../cli/bots/transplant/bot-transplant-export'

const BOT = 'bot-1'
const OTHER = 'bot-2'
const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

function tree(root: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(path)
      } else if (entry.isFile()) {
        out[relative(root, path)] =
          `${statSync(path).mtimeMs}:${createHash('sha256').update(readFileSync(path)).digest('hex')}`
      }
    }
  }
  walk(root)
  return out
}

function sourceProfile(root: string) {
  const userData = join(root, 'orca')
  const home = join(root, 'bots', 'sounder')
  const claude = join(root, 'claude-projects')
  mkdirSync(join(userData, 'profiles', 'local-default'), { recursive: true })
  mkdirSync(join(home, 'skills'), { recursive: true })
  writeFileSync(join(home, 'SOUL.md'), 'I build Sounder.\n')
  symlinkSync(join(home, 'skills'), join(home, 'skills-link'))
  const attachment = join(userData, 'agent-session-attachments', 'a', 'shot one.png')
  mkdirSync(join(attachment, '..'), { recursive: true })
  writeFileSync(attachment, 'png')

  const profile = new SyncDatabase(join(userData, 'profiles', 'local-default', 'profile-state.db'))
  profile.exec(
    'CREATE TABLE profile_state_documents (domain TEXT PRIMARY KEY, payload TEXT NOT NULL, domain_version INTEGER NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, content_hash TEXT NOT NULL)'
  )
  const doc = profile.prepare('INSERT INTO profile_state_documents VALUES (?, ?, 1, 1, 0, ?)')
  doc.run(
    'bots',
    JSON.stringify([
      { id: BOT, name: 'Sounder', folderWorkspaceId: 'ws-1' },
      { id: OTHER, name: 'Atlas' }
    ]),
    'h'
  )
  doc.run(
    'folderWorkspaces',
    JSON.stringify([{ id: 'ws-1', folderPath: home, projectGroupId: 'g' }]),
    'h'
  )
  doc.run(
    'automations',
    JSON.stringify([
      { id: 'a1', bot: { botId: BOT } },
      { id: 'a2', bot: { botId: OTHER } }
    ]),
    'h'
  )
  profile.close()

  const itemsDb = new SyncDatabase(join(userData, 'bot-items.sqlite'))
  migrateBotItems(itemsDb)
  ensureKeptWaitingAsks(itemsDb)
  ensureBotItemTimelineTables(itemsDb)
  const items = new BotItemsStore(itemsDb, false)
  for (const ownerBotId of [BOT, OTHER]) {
    items.add(
      {
        ownerBotId,
        chatId: 'chat-1',
        source: { kind: 'home', title: null },
        title: 'Ship it',
        description: `See ${attachment}.`,
        status: 'working',
        links: []
      },
      { kind: 'bot', botId: ownerBotId, chatId: 'chat-1' },
      1_800_000_000_000
    )
  }
  for (const { uid, owner_bot_id: owner } of itemsDb
    .prepare('SELECT uid, owner_bot_id FROM items')
    .all()) {
    const itemUid = String(uid)
    items.recordBotTurn({
      itemUid,
      chatId: 'chat-1',
      sessionId: 'chat-1',
      turnId: `turn-${String(owner)}`,
      startedAt: 1
    })
    items.recordWorkerRuns([
      {
        itemUid,
        ref: `d-${String(owner)}`,
        dispatchId: `d-${String(owner)}`,
        startedAt: 2,
        settledAt: 3,
        fromChat: 'chat-1'
      }
    ])
  }
  items.recordChatNames([
    { chatId: 'chat-1', title: 'Sounder Designer', home: false },
    { chatId: 'elsewhere', title: 'Not ours', home: false }
  ])
  items.recordOfflineGap(1_799_000_000_000, 1_799_000_000_500)
  items.recordOfflineGap(1_800_000_000_100, 1_800_000_000_900)
  items.dispose()
  BotWorkStore.open(join(userData, 'bot-work.sqlite')).dispose()

  const sessions = new SyncDatabase(join(userData, 'agent-session-domain.db'))
  sessions.exec(`CREATE TABLE agent_session_records (session_id TEXT PRIMARY KEY, record_json TEXT NOT NULL,
    adopted_native_id TEXT GENERATED ALWAYS AS (json_extract(record_json,'$.providerHandleChain[#-1].handle.sessionId')) VIRTUAL);
    CREATE TABLE agent_session_tabs (tab_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, position INTEGER NOT NULL);`)
  sessions.prepare('INSERT INTO agent_session_records (session_id, record_json) VALUES (?, ?)').run(
    'chat-1',
    JSON.stringify({
      provider: 'claude',
      conversationName: 'Sounder Designer',
      launchDirectory: home,
      location: { workspaceId: 'folder:ws-1' },
      providerHandleChain: [{ handle: { sessionId: 'claude-1' } }]
    })
  )
  sessions.prepare("INSERT INTO agent_session_tabs VALUES ('t', 'chat-1', 0)").run()
  sessions.close()
  const bucket = join(claude, home.replace(/[^a-zA-Z0-9]/g, '-'))
  mkdirSync(bucket, { recursive: true })
  writeFileSync(join(bucket, 'claude-1.jsonl'), '{"type":"user"}\n')
  return { userData, home, claude }
}

it('copies only the chosen bot, leaves the source untouched and lists every bundle file', async () => {
  const root = mkdtempSync(join(tmpdir(), 'bot-transplant-export-'))
  roots.push(root)
  const { userData, home, claude } = sourceProfile(root)
  const before = { profile: tree(userData), home: tree(home), claude: tree(claude) }
  const out = join(root, 'bundle')

  const manifest = await exportBotTransplantBundle({
    fromUserDataPath: userData,
    bot: 'sounder',
    outPath: out,
    claudeProjectsDirs: [claude],
    codexSessionsDirs: []
  })

  expect({ profile: tree(userData), home: tree(home), claude: tree(claude) }).toEqual(before)
  expect(
    BotTransplantManifestSchema.parse(
      JSON.parse(readFileSync(join(out, BOT_TRANSPLANT_MANIFEST), 'utf8'))
    )
  ).toEqual(manifest)
  expect(manifest.schemas.botItems.userVersion).toBeGreaterThan(0)
  expect(manifest.counts).toMatchObject({
    items: 1,
    automations: 1,
    sessions: 1,
    transcripts: 1,
    citedFiles: 1
  })
  expect(manifest.sessions[0]).toMatchObject({
    title: 'Sounder Designer',
    tabbed: true,
    nativeId: 'claude-1'
  })
  const bundleRows = (table: string): Record<string, unknown>[] =>
    JSON.parse(readFileSync(join(out, 'bot-items', `${table}.json`), 'utf8'))
  // Only the bot's items' time-breakdown rows, the chat names they cite, and sleeps since its first item.
  expect(bundleRows('item_bot_turns').map((row) => row.turn_id)).toEqual([`turn-${BOT}`])
  expect(bundleRows('item_worker_runs')).toMatchObject([
    { dispatch_id: `d-${BOT}`, from_chat: 'chat-1' }
  ])
  expect(bundleRows('item_chat_names').map((row) => row.chat_id)).toEqual(['chat-1'])
  expect(bundleRows('host_offline_gaps').map((row) => row.started_at)).toEqual([1_800_000_000_100])
  expect(manifest.symlinks).toEqual([{ path: 'home/skills-link', target: join(home, 'skills') }])
  const files = tree(out)
  delete files[BOT_TRANSPLANT_MANIFEST]
  expect(Object.keys(files).sort()).toEqual(manifest.files.map((file) => file.path))
  for (const file of manifest.files) {
    expect(
      createHash('sha256')
        .update(readFileSync(join(out, file.path)))
        .digest('hex')
    ).toBe(file.sha256)
  }
  expect(
    readFileSync(join(out, 'files', 'agent-session-attachments', 'a', 'shot one.png'), 'utf8')
  ).toBe('png')
})
