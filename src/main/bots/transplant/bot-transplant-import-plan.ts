// The bot record and automations a bundle becomes in this profile, and what the owner must redo by hand.
import { BotSchema } from '../../../shared/bots/bot-record-schemas'
import type { Bot } from '../../../shared/bot-types'
import type { AutomationCreateInput } from '../../../shared/automations/automation-definition'
import {
  isBotTransplantRow,
  type BotTransplantRow
} from '../../../shared/bots/transplant/bot-transplant-bundle'
import { remapText, type BotTransplantRemap } from './bot-transplant-remap'

/** Links that belong to the source's sign-ins or another person: each must be made again here. */
const DROPPED_LINKS = [
  'github',
  'slack',
  'slackApps',
  'slackMirror',
  'linear',
  'linearWorkspaces',
  'discordServers',
  'telegramBots',
  'telegramMirror',
  'larkApps',
  'members',
  'shares',
  'projectSecretGrants'
] as const

export type BotTransplantRecordPlan = {
  bot: Bot
  /** Links the source had that the import left off, by field. */
  droppedLinks: string[]
  /** The source's bound project, when no repo here has its path. */
  unboundProject: string | null
}

export function planTransplantedBot(input: {
  bundleBot: BotTransplantRow
  remap: BotTransplantRemap
  folder: string
  /** This profile's repo with the source repo's path, if any. */
  projectId: string | null
}): BotTransplantRecordPlan {
  const remapped: unknown = JSON.parse(remapText(input.remap, JSON.stringify(input.bundleBot)))
  const record: BotTransplantRow = isBotTransplantRow(remapped) ? { ...remapped } : {}
  const droppedLinks = DROPPED_LINKS.filter((field) => isLinked(record[field]))
  for (const field of DROPPED_LINKS) {
    delete record[field]
  }
  delete record.firstRun
  delete record.remoteOfferKickoff
  const sourceProject = typeof record.projectId === 'string' ? record.projectId : null
  const homeChat =
    typeof input.bundleBot.chatSessionId === 'string' ? input.bundleBot.chatSessionId : null
  const bot = BotSchema.parse({
    ...record,
    folder: input.folder,
    // Set by the create once the home workspace exists.
    folderWorkspaceId: 'pending',
    paused: true,
    members: [],
    slack: null,
    linear: null,
    github: null,
    projectSecretGrants: [],
    projectId: input.projectId ?? undefined,
    chatSessionId: homeChat ? (input.remap.sessions.get(homeChat) ?? null) : null
  })
  return {
    bot,
    droppedLinks,
    unboundProject: sourceProject && !input.projectId ? sourceProject : null
  }
}

function isLinked(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0
  }
  return value !== null && value !== undefined && value !== false
}

const AUTOMATION_FIELDS = [
  'name',
  'prompt',
  'precheck',
  'agentId',
  'extraAgentArgs',
  'runContext',
  'sourceContext',
  'bot',
  'on',
  'once',
  'projectId',
  'workspaceMode',
  'baseBranch',
  'reuseSession',
  'timezone',
  'timezoneExplicit',
  'rrule',
  'dtstart',
  'missedRunGraceMinutes'
] as const

/** An automation as this profile creates it: off, and run in the bot's new home. */
export function planTransplantedAutomation(input: {
  automation: BotTransplantRow
  remap: BotTransplantRemap
  workspaceId: string
}): { id: string; create: AutomationCreateInput } {
  const remapped: unknown = JSON.parse(remapText(input.remap, JSON.stringify(input.automation)))
  const source: BotTransplantRow = isBotTransplantRow(remapped) ? remapped : {}
  const fields = Object.fromEntries(
    AUTOMATION_FIELDS.filter((field) => source[field] !== undefined).map((field) => [
      field,
      source[field]
    ])
  )
  const id = String(source.id)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fields come from an automation this Orca's own store wrote; createAutomation validates what it keeps.
  const create = {
    ...fields,
    workspaceMode: 'existing',
    workspaceId: input.workspaceId,
    enabled: false
  } as AutomationCreateInput
  return { id, create }
}
