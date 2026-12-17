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
} from '../../main/bots/transplant/bot-transplant-export'
import type { BotTransplantManifest } from '../../shared/bots/transplant/bot-transplant-bundle'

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
  }
}
