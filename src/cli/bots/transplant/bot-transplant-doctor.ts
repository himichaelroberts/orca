// `orca bot transplant doctor`: what is left before a transplanted bot can take over from its source.
// It compares the bot here with the source profile's copy, read through a snapshot like the export,
// and lists the sign-ins to redo and whether the source copy could still act.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import type { BotTransplantRow as Json } from '../../../shared/bots/transplant/bot-transplant-bundle'
import {
  pickBot,
  readActiveProfileId,
  readProfileDocuments,
  snapshotDatabase
} from './bot-transplant-export-sources'

export type DoctorStatus = 'ok' | 'todo' | 'warn'
export type DoctorCheck = { status: DoctorStatus; check: string; detail: string }

/** Connections the import leaves behind, by the label its owner knows them by. */
const LINKS: readonly (readonly [string, string])[] = [
  ['github', 'GitHub'],
  ['slack', 'Slack'],
  ['slackApps', 'Slack apps'],
  ['slackMirror', 'Slack mirror'],
  ['linear', 'Linear'],
  ['linearWorkspaces', 'Linear workspaces'],
  ['discordServers', 'Discord'],
  ['telegramBots', 'Telegram'],
  ['telegramMirror', 'Telegram mirror'],
  ['larkApps', 'Lark'],
  ['google', 'Google'],
  ['googleAccounts', 'Google accounts'],
  ['shares', 'Shares'],
  ['members', 'Members']
]

const present = (value: unknown): boolean =>
  Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== false

export type DoctorTarget = {
  bot: Json
  automations: readonly Json[]
  chats: number
  /** bots.list's connectorStatus: absent without Orca Cloud. */
  cloud: string | undefined
}

export type DoctorSource = { bot: Json; automations: readonly Json[] }

export function transplantDoctorChecks(target: DoctorTarget, source?: DoctorSource): DoctorCheck[] {
  const name = String(target.bot.name)
  const enabled = target.automations.filter((automation) => automation.enabled === true)
  const checks: DoctorCheck[] = [
    target.bot.paused === true
      ? { status: 'todo', check: 'Paused', detail: `Unpause ${name} in Orca when you are ready.` }
      : { status: 'ok', check: 'Paused', detail: `${name} is running here.` },
    {
      status: 'ok',
      check: 'Automations',
      detail: `${enabled.length} of ${target.automations.length} on.`
    },
    {
      status: target.chats > 0 && target.bot.chatSessionId ? 'ok' : 'todo',
      check: 'Chats',
      detail: `${target.chats} chats${target.bot.chatSessionId ? ', Home chat set' : ', no Home chat'}.`
    },
    target.cloud === undefined || target.cloud === 'ok'
      ? {
          status: 'ok',
          check: 'Orca Cloud',
          detail: target.cloud ? 'Signed in.' : 'Not used here.'
        }
      : { status: 'todo', check: 'Orca Cloud', detail: `Sign this Orca in (${target.cloud}).` }
  ]
  if (!source) {
    return checks
  }
  for (const [field, label] of LINKS) {
    if (present(source.bot[field]) && !present(target.bot[field])) {
      checks.push({ status: 'todo', check: label, detail: `Link ${label} again for ${name}.` })
    }
  }
  if (source.bot.paused !== true) {
    checks.push({
      status: 'warn',
      check: 'Source copy',
      detail: `${name} is not paused in the source profile; pause it there before unpausing here.`
    })
  }
  const sourceOn = source.automations.filter((automation) => automation.enabled === true)
  if (sourceOn.length > 0) {
    checks.push({
      status: 'warn',
      check: 'Source automations',
      detail: `${sourceOn.length} still on in the source profile; they would run in both Orcas.`
    })
  }
  return checks
}

/** The source profile's copy of the bot and its automations, from a snapshot; nothing there is written. */
export async function readDoctorSource(input: {
  fromUserDataPath: string
  bot: string
  profileId?: string
}): Promise<DoctorSource> {
  const userData = resolve(input.fromUserDataPath)
  const profileId = input.profileId ?? readActiveProfileId(userData)
  const snapshot = await mkdtemp(join(tmpdir(), 'orca-bot-transplant-doctor-'))
  try {
    const db = await snapshotDatabase(
      join(userData, 'profiles', profileId, 'profile-state.db'),
      join(snapshot, 'profile-state.db')
    )
    const { documents } = readProfileDocuments(db)
    db.close()
    const bot = pickBot(documents.bots, input.bot)
    const automations = documents.automations.filter((automation) => {
      const target = automation.bot
      return (
        (typeof target === 'object' && target !== null && 'botId' in target
          ? target.botId === bot.id
          : false) || automation.workspaceId === `folder:${String(bot.folderWorkspaceId)}`
      )
    })
    return { bot, automations }
  } finally {
    await rm(snapshot, { recursive: true, force: true })
  }
}
