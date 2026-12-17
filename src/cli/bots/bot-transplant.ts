import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { CommandHandler } from '../dispatch/dispatch'
import {
  getRepeatedStringFlag,
  getRequiredStringFlag,
  getOptionalStringFlag
} from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { rejectRemoteSelectionFlags } from '../dispatch/remote-selection-flag-rejection'
import { reenterPackagedElectron } from '../runtime/app-launch/packaged-cli-interpreter'
import { RuntimeClientError } from '../runtime/connection/types'
import {
  BotTransplantExportError,
  exportBotTransplantBundle
} from './transplant/bot-transplant-export'
import type { BotTransplantManifest } from '../../shared/bots/transplant/bot-transplant-bundle'
import type { BotTransplantReport } from '../../shared/bots/transplant/bot-transplant-report'
import { callBots, type BotsListResult } from './bot'
import type { BotChatsResult } from './bot-chats-format'
import {
  readDoctorSource,
  transplantDoctorChecks,
  type DoctorCheck
} from './transplant/bot-transplant-doctor'
import {
  botTransplantRows,
  isBotTransplantRow
} from '../../shared/bots/transplant/bot-transplant-bundle'

function expandHome(path: string): string {
  return resolve(
    path === '~' ? homedir() : path.startsWith('~/') ? join(homedir(), path.slice(2)) : path
  )
}

function formatExport(result: { out: string; manifest: BotTransplantManifest }): string {
  const { manifest } = result
  const counts = Object.entries(manifest.counts)
    .map(([name, count]) => `${name}: ${count}`)
    .join(', ')
  const missing = manifest.sessions.filter((session) => session.nativeId && !session.transcript)
  return [
    `Exported ${manifest.bot.name} (${manifest.bot.id}) to ${result.out}`,
    `home: ${manifest.source.homePath}`,
    counts,
    ...missing.map(
      (session) =>
        `no transcript found for ${session.provider} chat ${session.title ?? session.sessionId}`
    )
  ].join('\n')
}

function formatImport(report: BotTransplantReport): string {
  const verb = report.dryRun ? 'Would import' : 'Imported'
  return [
    `${verb} ${report.bot.name} (${report.bot.id}), paused, into ${report.bot.homePath}`,
    `items: ${report.items.counts.items ?? 0}, work: ${report.work.count}, automations (off): ${report.automations.length}`,
    ...report.remap.paths.map((pair) => `  ${pair.from} -> ${pair.to}`),
    ...report.chats.map(
      (chat) =>
        `chat ${chat.title ?? chat.from} (${chat.provider}): ${chat.adopted === null ? `opens as ${chat.to}` : chat.adopted ? `opened as ${chat.to}` : `not opened: ${chat.refusal ?? 'refused'}`}`
    ),
    ...report.blockers.map((blocker) => `blocked: ${blocker}`),
    ...report.todo.map((todo) => `to do: ${todo}`),
    ...(report.dryRun && report.blockers.length === 0 ? ['Rerun without --dry-run to import.'] : [])
  ].join('\n')
}

function formatDoctor(checks: readonly DoctorCheck[]): string {
  const mark = { ok: 'ok  ', todo: 'todo', warn: 'WARN' } as const
  return checks.map((entry) => `${mark[entry.status]}  ${entry.check}: ${entry.detail}`).join('\n')
}

export const BOT_TRANSPLANT_HANDLERS: Record<string, CommandHandler> = {
  'bot transplant export': async ({ flags, json }) => {
    rejectRemoteSelectionFlags(
      flags,
      'bot transplant export; it reads a profile folder on this machine.'
    )
    reenterPackagedElectron()
    const out = expandHome(getRequiredStringFlag(flags, 'out'))
    const claudeProjects = getRepeatedStringFlag(flags, 'claude-projects')
    const codexSessions = getRepeatedStringFlag(flags, 'codex-sessions')
    try {
      const manifest = await exportBotTransplantBundle({
        fromUserDataPath: expandHome(getRequiredStringFlag(flags, 'from-profile')),
        bot: getRequiredStringFlag(flags, 'bot'),
        outPath: out,
        profileId: getOptionalStringFlag(flags, 'profile-id'),
        claudeProjectsDirs: claudeProjects.length
          ? claudeProjects.map(expandHome)
          : [join(homedir(), '.claude', 'projects')],
        codexSessionsDirs: codexSessions.length
          ? codexSessions.map(expandHome)
          : [join(homedir(), '.codex', 'sessions')]
      })
      printResult(
        { id: 'local', ok: true, result: { out, manifest }, _meta: { runtimeId: 'local' } },
        json,
        formatExport
      )
    } catch (error) {
      if (error instanceof BotTransplantExportError) {
        throw new RuntimeClientError('invalid_argument', error.message)
      }
      throw error
    }
  },
  'bot transplant import': async ({ flags, client, json }) => {
    const result = await callBots<BotTransplantReport>(client, 'bots.transplant.import', {
      bundlePath: expandHome(getRequiredStringFlag(flags, 'bundle')),
      dryRun: flags.has('dry-run')
    })
    printResult(result, json, formatImport)
  },
  'bot transplant doctor': async ({ flags, client, json }) => {
    const selector = getRequiredStringFlag(flags, 'bot')
    const listed = await callBots<BotsListResult>(client, 'bots.list')
    const key = selector.toLowerCase()
    const bot =
      listed.result.bots.find((entry) => entry.id === selector) ??
      listed.result.bots.find((entry) => entry.name.toLowerCase() === key)
    if (!bot) {
      throw new RuntimeClientError('invalid_argument', `No bot ${selector} here.`)
    }
    const [automations, chats] = await Promise.all([
      client.call<{ automations: unknown }>('automation.list', {}),
      callBots<BotChatsResult>(client, 'bots.chats', { botId: bot.id })
    ])
    const from = getOptionalStringFlag(flags, 'from-profile')
    let source
    try {
      source = from
        ? await readDoctorSource({
            fromUserDataPath: expandHome(from),
            bot: bot.id,
            profileId: getOptionalStringFlag(flags, 'profile-id')
          })
        : undefined
    } catch (error) {
      if (error instanceof BotTransplantExportError) {
        throw new RuntimeClientError('invalid_argument', error.message)
      }
      throw error
    }
    const checks = transplantDoctorChecks(
      {
        bot: { ...bot },
        automations: botTransplantRows(automations.result.automations).filter(
          (automation) =>
            automation.workspaceId === `folder:${bot.folderWorkspaceId}` ||
            (isBotTransplantRow(automation.bot) && automation.bot.botId === bot.id)
        ),
        chats: chats.result.chats.length,
        cloud: listed.result.connectorStatus
      },
      source
    )
    printResult({ ...listed, result: { checks } }, json, (value) => formatDoctor(value.checks))
  }
}
