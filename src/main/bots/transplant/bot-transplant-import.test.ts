import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import type { Bot } from '../../../shared/bot-types'
import type { AutomationCreateInput } from '../../../shared/automations/automation-definition'
import SyncDatabase from '../../sqlite/sync-database'
import { ensureKeptWaitingAsks } from '../bot-item-waiting-ask-keep'
import { migrateBotItems } from '../bot-items-schema'
import { readOpenChatBotItems } from '../bot-items-open-chat-read'
import { BotItemsStore } from '../bot-items-store'
import { ensureBotItemTimelineTables } from '../bot-item-timeline-tables'
import { BotWorkStore } from '../bot-work-store'
import { exportBotTransplantBundle } from '../../../cli/bots/transplant/bot-transplant-export'
import { importBotTransplant, type BotTransplantImportDeps } from './bot-transplant-import'
import { BOT, sourceProfile, tree } from './bot-transplant.test-fixture'

const roots: string[] = []
const stores: { dispose: () => void }[] = []
afterEach(() => {
  stores.splice(0).forEach((store) => store.dispose())
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

async function bundleAndTarget() {
  const root = mkdtempSync(join(tmpdir(), 'bot-transplant-import-'))
  roots.push(root)
  const source = sourceProfile(join(root, 'source'))
  const bundle = join(root, 'bundle')
  await exportBotTransplantBundle({
    fromUserDataPath: source.userData,
    bot: 'Sounder',
    outPath: bundle,
    claudeProjectsDirs: [source.claude],
    codexSessionsDirs: []
  })
  const userData = join(root, 'target', 'orca')
  const botsRoot = join(root, 'target', 'bots')
  mkdirSync(userData, { recursive: true })
  const itemsDb = new SyncDatabase(join(userData, 'bot-items.sqlite'))
  migrateBotItems(itemsDb)
  ensureKeptWaitingAsks(itemsDb)
  // A used profile has the open-chat index; reading it makes the table and its triggers.
  readOpenChatBotItems(itemsDb, true, 'none', ['none'], 1)
  ensureBotItemTimelineTables(itemsDb)
  const items = new BotItemsStore(itemsDb, false)
  // This host already recorded the same sleep from its own side.
  items.recordOfflineGap(1_800_000_000_000, 1_800_000_000_200)
  const work = BotWorkStore.open(join(userData, 'bot-work.sqlite'))
  const made: {
    bots: Bot[]
    automations: (AutomationCreateInput & { id: string })[]
    adopted: { home: string; chat: string; conversation: string }[]
    rekeyed: { from: string; to: string }[]
    ids: number
  } = { bots: [], automations: [], adopted: [], rekeyed: [], ids: 0 }
  const deps: BotTransplantImportDeps = {
    userDataPath: userData,
    botsRoot,
    bots: () => made.bots,
    repos: () => [],
    automations: () => [],
    createBot: async ({ bot, fill }) => {
      const home = join(botsRoot, bot.folder)
      mkdirSync(home, { recursive: true })
      await fill(home)
      const created = { ...bot, folderWorkspaceId: 'ws-new' }
      made.bots.push(created)
      return created
    },
    createAutomation: (input, id) => made.automations.push({ ...input, id }),
    items: () => ({
      importTransplant: async (rows, dryRun) => items.importTransplant(rows, dryRun)
    }),
    work: { importTransplant: async (rows, dryRun) => work.importTransplant(rows, dryRun) },
    seedLookAround: () => true,
    newSessionId: () => `new-${++made.ids}`,
    transcriptHomes: { claudeProjects: join(root, 'claude'), codexSessions: join(root, 'codex') },
    rekeyCredentials: async (from, to) => {
      made.rekeyed.push({ from, to })
      return { moved: [], unopened: ['old-tool'] }
    },
    adoptChat: async (bot, chat) => {
      made.adopted.push({ home: bot.folderWorkspaceId, chat: chat.to, conversation: chat.nativeId })
      return null
    }
  }
  stores.push(items, work)
  return { root, source, bundle, userData, botsRoot, itemsDb, made, deps }
}

it('imports the bot inert with its paths moved, and a second import refuses with nothing written', async () => {
  const { root, source, bundle, userData, botsRoot, itemsDb, made, deps } = await bundleAndTarget()
  const before = tree(root)

  const dry = await importBotTransplant(deps, bundle, true)
  expect(dry.blockers).toEqual([])
  expect(tree(root)).toEqual(before)
  expect(made.bots).toEqual([])

  const report = await importBotTransplant(deps, bundle, false)
  const home = join(botsRoot, 'sounder')
  const chat = 'new-2'
  expect(report.imported).toBe(true)
  expect(made.bots).toMatchObject([{ id: BOT, paused: true, chatSessionId: chat }])
  expect(made.rekeyed).toEqual([{ from: source.home, to: home }])
  expect(report.todo).toContain(
    'Sign in again to 1 of its tools; their saved credentials do not open here.'
  )
  expect(made.adopted).toEqual([{ home: 'ws-new', chat, conversation: 'claude-1' }])
  expect(
    readFileSync(join(root, 'claude', home.replace(/[^a-zA-Z0-9]/g, '-'), 'claude-1.jsonl'), 'utf8')
  ).toBe('{"type":"user"}\n')
  expect(made.automations).toMatchObject([
    {
      id: 'a1',
      name: 'Morning',
      enabled: false,
      workspaceId: 'folder:ws-new',
      prompt: `Read ${home}/SOUL.md`
    }
  ])
  expect(readFileSync(join(home, 'SOUL.md'), 'utf8')).toBe('I build Sounder.\n')
  expect(readlinkSync(join(home, 'skills-link'))).toBe(join(home, 'skills'))
  const cited = join(userData, 'agent-session-attachments', 'a', 'shot one.png')
  expect(readFileSync(cited, 'utf8')).toBe('png')
  const sourceRow = new SyncDatabase(join(source.userData, 'bot-items.sqlite'))
    .prepare('SELECT uid, number FROM items WHERE owner_bot_id = ?')
    .get(BOT)
  expect(itemsDb.prepare('SELECT uid, number, chat_id, description FROM items').all()).toEqual([
    { ...sourceRow, chat_id: chat, description: `See ${cited}.` }
  ])

  expect(itemsDb.prepare('SELECT chat_id FROM open_chat_items').all()).toEqual([{ chat_id: chat }])
  const eventJson = itemsDb
    .prepare('SELECT * FROM item_events')
    .all()
    .map((row) => JSON.stringify(row))
  expect(eventJson.join('\n')).toContain(`"chatId\\":\\"${chat}`)
  expect(eventJson.join('\n')).not.toContain('chat-1')

  // Time-breakdown rows arrive; the source's open turn ends at its last write, and a sleep this host
  // already holds is not counted twice.
  expect(
    itemsDb.prepare('SELECT chat_id, session_id, turn_id, ended_at FROM item_bot_turns').all()
  ).toEqual([
    { chat_id: chat, session_id: chat, turn_id: `turn-${BOT}`, ended_at: 1_800_000_000_000 }
  ])
  expect(itemsDb.prepare('SELECT dispatch_id, from_chat FROM item_worker_runs').all()).toEqual([
    { dispatch_id: `d-${BOT}`, from_chat: chat }
  ])
  expect(itemsDb.prepare('SELECT chat_id FROM item_chat_names').all()).toEqual([{ chat_id: chat }])
  expect(itemsDb.prepare('SELECT started_at FROM host_offline_gaps').all()).toEqual([
    { started_at: 1_800_000_000_000 }
  ])

  const after = tree(root)
  await expect(importBotTransplant(deps, bundle, false)).rejects.toThrow(/already here/)
  expect(tree(root)).toEqual(after)
})

it('refuses a bundle whose files changed after export', async () => {
  const { bundle, deps } = await bundleAndTarget()
  writeFileSync(join(bundle, 'home', 'SOUL.md'), 'edited\n')
  await expect(importBotTransplant(deps, bundle, true)).rejects.toThrow(/SOUL\.md/)
})
