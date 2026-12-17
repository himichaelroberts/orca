// Applies a transplant bundle to this profile. The dry run reads everything and writes nothing; the import
// refuses whenever the dry run would show a blocker. What it makes is inert: the bot is paused, its
// automations are off, and no chat gets a turn.
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, symlink, writeFile } from 'node:fs/promises'
import { dirname, join, normalize } from 'node:path'
import type { Bot } from '../../../shared/bot-types'
import type {
  Automation,
  AutomationCreateInput
} from '../../../shared/automations/automation-definition'
import type { Repo } from '../../../shared/repository/repo-types'
import {
  BOT_TRANSPLANT_ITEM_TABLES,
  BOT_TRANSPLANT_PATHS as P,
  type BotTransplantItemTable,
  type BotTransplantRow
} from '../../../shared/bots/transplant/bot-transplant-bundle'
import { botHomeFolder } from '../bot-home'
import type { BotItemsRemote } from '../bot-items-ops'
import type { BotWorkRecord } from '../bot-work-record'
import type { BotTransplantCreateRequest } from './bot-transplant-create'
import { BotTransplantImportError, readBotTransplantBundle } from './bot-transplant-bundle-read'
import {
  botTransplantRemap,
  remapRow,
  remapText,
  remapSymlinkTarget,
  type BotTransplantRemap
} from './bot-transplant-remap'
import { planTransplantedAutomation, planTransplantedBot } from './bot-transplant-import-plan'
import {
  placeTranscripts,
  planTransplantedChats,
  type BotTransplantChat,
  type TranscriptHomes
} from './bot-transplant-chats'
import type { BotTransplantReport } from '../../../shared/bots/transplant/bot-transplant-report'

export type { BotTransplantReport }

export type BotTransplantImportDeps = {
  userDataPath: string
  botsRoot: string
  bots: () => readonly Bot[]
  repos: () => readonly Repo[]
  automations: () => readonly Automation[]
  createBot: (request: BotTransplantCreateRequest) => Promise<Bot>
  createAutomation: (input: AutomationCreateInput, id: string) => void
  items: () => Pick<BotItemsRemote, 'importTransplant'>
  work: Pick<BotWorkRecord, 'importTransplant'>
  /** Seeds the bot's Look around state; false when the state does not parse. */
  seedLookAround: (botId: string, state: unknown) => boolean
  newSessionId: () => string
  transcriptHomes: TranscriptHomes
  /** Opens the chat on its provider conversation without a turn; the refusal's text when it cannot. */
  adoptChat: (bot: Bot, chat: BotTransplantChat) => Promise<string | null>
  /** Seals the old home's tool credentials again for the new one; see rekeyBotToolCredentials. */
  rekeyCredentials: (
    fromHome: string,
    toHome: string
  ) => Promise<{ moved: string[]; unopened: string[] }>
}

export async function importBotTransplant(
  deps: BotTransplantImportDeps,
  bundlePath: string,
  dryRun: boolean
): Promise<BotTransplantReport> {
  const bundle = await readBotTransplantBundle(bundlePath)
  const { manifest } = bundle
  const botId = manifest.bot.id
  const chats = planTransplantedChats(manifest, deps.newSessionId)
  const sessions = new Map(chats.map((chat) => [chat.from, chat.to]))
  const folder = String(bundle.bot.folder)
  const homePath = botHomeFolder({ folder }, deps.botsRoot)
  const remap = botTransplantRemap({
    source: {
      userDataPath: manifest.source.userDataPath,
      homePath: manifest.source.homePath,
      linkedSkillsPath: join(manifest.source.userDataPath, 'bot-linked-skills', botId)
    },
    target: {
      userDataPath: deps.userDataPath,
      homePath,
      linkedSkillsPath: join(deps.userDataPath, 'bot-linked-skills', botId)
    },
    sessions
  })
  const sourceRepo = bundle.repo
  const repo = sourceRepo
    ? deps.repos().find((entry) => normalize(entry.path) === normalize(String(sourceRepo.path)))
    : undefined
  const plan = planTransplantedBot({
    bundleBot: bundle.bot,
    remap,
    folder,
    projectId: repo ? `repo:${repo.id}` : null
  })

  const blockers: string[] = []
  const bots = deps.bots()
  if (bots.some((bot) => bot.id === botId)) {
    blockers.push(`A bot with id ${botId} is already here.`)
  }
  if (bots.some((bot) => bot.name.toLowerCase() === plan.bot.name.toLowerCase())) {
    blockers.push(`A bot named ${plan.bot.name} is already here; rename one first.`)
  }
  if (
    await lstat(homePath).then(
      () => true,
      () => false
    )
  ) {
    blockers.push(`${homePath} already exists.`)
  }
  const automationIds = new Set(deps.automations().map((automation) => automation.id))
  const automations = bundle.automations.map((automation) =>
    planTransplantedAutomation({ automation, remap, workspaceId: 'pending' })
  )
  for (const automation of automations.filter(({ id }) => automationIds.has(id))) {
    blockers.push(`An automation with id ${automation.id} is already here.`)
  }
  const itemRows = remapItemRows(bundle.items, remap)
  const items = await deps.items().importTransplant(itemRows, true)
  if (items.unknownColumns.length > 0) {
    blockers.push(
      `The source's items have columns this Orca lacks: ${items.unknownColumns.join(', ')}.`
    )
  }
  for (const [kind, count] of Object.entries(items.clashes)) {
    if (count > 0) {
      blockers.push(`${count} item ${kind} already exist here.`)
    }
  }
  const workRows = bundle.work.map((row) => remapRow(remap, row))
  const work = await deps.work.importTransplant(workRows, true)
  if (work.clashes > 0) {
    blockers.push(`${work.clashes} work rows already exist here.`)
  }

  const todo = [
    ...plan.droppedLinks.map(
      (field) => `Link ${field} again for ${plan.bot.name}; it was left behind.`
    ),
    ...(plan.unboundProject && sourceRepo
      ? [`Add the repo at ${String(sourceRepo.path)} and bind it to ${plan.bot.name}.`]
      : []),
    `Turn on the automations you want; all ${automations.length} came in off.`,
    `Unpause ${plan.bot.name} when you are ready; it came in paused.`
  ]
  const adopted = new Map<string, string | null>()
  const report = (imported: boolean): BotTransplantReport => ({
    dryRun,
    imported,
    bot: { id: botId, name: plan.bot.name, folder, homePath, paused: true },
    blockers,
    todo,
    remap: {
      paths: remap.paths.map(([from, to]) => ({ from, to })),
      sessions: [...remap.sessions].map(([from, to]) => ({ from, to }))
    },
    items,
    work: { count: work.count, clashes: work.clashes },
    automations: automations.map(({ id, create }) => ({ id, name: create.name, enabled: false })),
    chats: chats.map((chat) => {
      const refusal = adopted.get(chat.to)
      return {
        from: chat.from,
        to: chat.to,
        provider: chat.provider,
        title: chat.title,
        adopted: imported ? refusal === null : null,
        ...(refusal ? { refusal } : {})
      }
    })
  })
  if (dryRun) {
    return report(false)
  }
  if (blockers.length > 0) {
    throw new BotTransplantImportError(`Not imported: ${blockers.join(' ')}`)
  }

  const bot = await deps.createBot({
    bot: plan.bot,
    fill: (path) => copyBundleTree(bundle.root, manifest, P.home, path, remap)
  })
  const linkedSkills = join(deps.userDataPath, 'bot-linked-skills', botId)
  await copyBundleTree(bundle.root, manifest, P.linkedSkills, linkedSkills, remap)
  await copyBundleTree(bundle.root, manifest, P.files, deps.userDataPath, remap, true)
  const written = await deps.items().importTransplant(itemRows, false)
  await deps.work.importTransplant(workRows, false)
  const workspaceId = `folder:${bot.folderWorkspaceId}`
  for (const automation of bundle.automations) {
    const planned = planTransplantedAutomation({ automation, remap, workspaceId })
    deps.createAutomation(planned.create, planned.id)
  }
  if (bundle.lookAround && !deps.seedLookAround(botId, lookAroundState(bundle.lookAround, botId))) {
    todo.push('Look around started empty; its saved state did not read.')
  }
  if (bundle.memoryHistory !== null) {
    const file = join(deps.userDataPath, 'bot-memory-history', `${botId}.json`)
    await mkdir(dirname(file), { recursive: true })
    // Entries name the chat that made them and the files they touched.
    const history = remapText(remap, JSON.stringify(bundle.memoryHistory))
    await writeFile(file, `${history}\n`, { flag: 'wx' })
  }
  if (bundle.memorySalvage !== null) {
    todo.push('Memory salvage was not imported; this Orca has no way to seed it.')
  }
  try {
    const { unopened } = await deps.rekeyCredentials(manifest.source.homePath, homePath)
    if (unopened.length > 0) {
      todo.push(
        `Sign in again to ${unopened.length} of its tools; their saved credentials do not open here.`
      )
    }
  } catch (error) {
    todo.push(
      `Its tool credentials were not moved: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  await placeTranscripts({
    bundleRoot: bundle.root,
    manifest,
    chats,
    homePath,
    homes: deps.transcriptHomes
  })
  for (const chat of chats) {
    const refusal = await deps
      .adoptChat(bot, chat)
      .catch((error: unknown) => (error instanceof Error ? error.message : String(error)))
    adopted.set(chat.to, refusal)
    if (refusal) {
      todo.push(`Chat ${chat.title ?? chat.from} did not open here: ${refusal}`)
    }
  }
  return { ...report(true), items: written }
}

// Columns that hold a chat id whole; any other string column has its paths and chat ids remapped.
const CHAT_COLUMNS: Partial<Record<BotTransplantItemTable, readonly string[]>> = {
  items: ['chat_id'],
  open_chat_items: ['chat_id'],
  item_bot_turns: ['chat_id', 'session_id'],
  item_worker_runs: ['from_chat'],
  item_chat_names: ['chat_id']
}

function remapItemRows(
  rows: Awaited<ReturnType<typeof readBotTransplantBundle>>['items'],
  remap: BotTransplantRemap
): Record<BotTransplantItemTable, BotTransplantRow[]> {
  const out = { ...rows }
  for (const table of BOT_TRANSPLANT_ITEM_TABLES) {
    out[table] = rows[table].map((row) => remapRow(remap, row, CHAT_COLUMNS[table]))
  }
  return out
}

function lookAroundState(slice: unknown, botId: string): unknown {
  if (typeof slice !== 'object' || slice === null || !('bots' in slice)) {
    return null
  }
  const bots: unknown = slice.bots
  return typeof bots === 'object' && bots !== null && botId in bots
    ? Object.entries(bots).find(([id]) => id === botId)?.[1]
    : null
}

/** The manifest's files and links under `prefix`, into `target`; links into remapped folders follow
 *  them. `keepExisting`: a file already at its place is left alone (cited files shared by bots). */
async function copyBundleTree(
  root: string,
  manifest: Awaited<ReturnType<typeof readBotTransplantBundle>>['manifest'],
  prefix: string,
  target: string,
  remap: BotTransplantRemap,
  keepExisting = false
): Promise<void> {
  const under = (path: string) => path.startsWith(`${prefix}/`)
  for (const file of manifest.files.filter((entry) => under(entry.path))) {
    const to = join(target, file.path.slice(prefix.length + 1))
    await mkdir(dirname(to), { recursive: true })
    try {
      await copyFile(join(root, file.path), to, constants.COPYFILE_EXCL)
    } catch (error) {
      if (!keepExisting || !isExistsError(error)) {
        throw error
      }
    }
  }
  for (const link of manifest.symlinks.filter((entry) => under(entry.path))) {
    const to = join(target, link.path.slice(prefix.length + 1))
    await mkdir(dirname(to), { recursive: true })
    await symlink(remapSymlinkTarget(remap, link.target), to)
  }
}

function isExistsError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EEXIST'
}
