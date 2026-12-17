import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  BOT_TRANSPLANT_MANIFEST,
  BotTransplantManifestSchema
} from '../../../shared/bots/transplant/bot-transplant-bundle'
import { exportBotTransplantBundle } from '../../../cli/bots/transplant/bot-transplant-export'
import { BOT, sourceProfile, tree } from './bot-transplant.test-fixture'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))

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
