// `bots.transplant.import`: a bot moved from another Orca profile. Callable by the local CLI, so an
// agent can run it; what it makes stays inert (paused, automations off, no turns) until the owner
// unpauses the bot in Orca. No parameter changes that.
import { randomUUID } from 'node:crypto'
import { BotTransplantImport } from '../../../../shared/rpc-contract/bots-transplant-params'
import { getProfileUserDataPath } from '../../../orca-profiles/profile-storage-paths'
import { botsRootFolder } from '../../../bots/bot-home'
import { rekeyBotToolCredentials } from '../../../bots/transplant/bot-transplant-credentials'
import { BotTransplantImportError } from '../../../bots/transplant/bot-transplant-bundle-read'
import { importBotTransplant } from '../../../bots/transplant/bot-transplant-import'
import type { BotTransplantChat } from '../../../bots/transplant/bot-transplant-chats'
import { botWorkspaceSelector } from '../../../bots/bot-chat-session'
import {
  claudeProjectsHostDirs,
  codexHomeSessionsDir
} from '../../../ai-vault/discovery/session-scanner-roots'
import { structuredAgentSessionCreateParams } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-create'
import { CreateParams } from '../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-core-params'
import type { Bot } from '../../../../shared/bot-types'
import { requireRenameStructuredHost } from './structured-sessions/creation/structured-agent-session-gate'
import { handleStructuredAgentSessionCreate } from './structured-sessions/creation/structured-agent-session-create-handler'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../core'

/** Opens the chat on its provider conversation, as a resume does: no message, so no turn. */
async function adoptChat(context: RpcContext, bot: Bot, chat: BotTransplantChat) {
  const created = await handleStructuredAgentSessionCreate(
    CreateParams.parse(
      structuredAgentSessionCreateParams({
        sessionId: chat.to,
        worktree: botWorkspaceSelector(bot),
        agent: chat.provider,
        resumeFrom: { providerSessionId: chat.nativeId },
        randomUuid: randomUUID
      })
    ),
    context
  )
  if (!created.ok) {
    return `refused (${JSON.stringify(created.refusal)})`
  }
  // A Codex rollout carries no title, so the chat would show its first message; keep the old name.
  if (chat.title) {
    const host = await requireRenameStructuredHost(context, chat.to)
    await host.setUserConversationName(chat.to, chat.title, 'rename')
  }
  return null
}

function transplantDeps(context: RpcContext) {
  const { runtime } = context
  const store = runtime.requireStore()
  const { listAutomations, createAutomation } = store
  if (!listAutomations || !createAutomation) {
    throw new InvalidArgumentError('This Orca keeps no automations; a bot cannot be imported here.')
  }
  return {
    userDataPath: getProfileUserDataPath(),
    botsRoot: botsRootFolder(),
    bots: () => runtime.bots.list(),
    repos: () => store.getRepos(),
    automations: () => listAutomations.call(store),
    createBot: runtime.bots.createTransplanted,
    createAutomation: (input: Parameters<typeof createAutomation>[0], id: string) => {
      createAutomation.call(store, input, { id })
    },
    items: () => runtime.botItems.store(false),
    work: runtime.botWork,
    seedLookAround: (botId: string, state: unknown) => runtime.lookAround.seed(botId, state),
    newSessionId: randomUUID,
    transcriptHomes: {
      claudeProjects: claudeProjectsHostDirs()[0],
      codexSessions: codexHomeSessionsDir()
    },
    adoptChat: (bot: Bot, chat: BotTransplantChat) => adoptChat(context, bot, chat),
    rekeyCredentials: rekeyBotToolCredentials
  }
}

export const BOT_TRANSPLANT_IMPORT_METHOD = defineMethod({
  name: 'bots.transplant.import',
  permission: 'workspace',
  share: 'not-shared',
  params: BotTransplantImport,
  handler: async ({ bundlePath, dryRun }, context) => {
    const { runtime, caller } = context
    runtime.bots.assertEnabled()
    // The bundle is a path on this computer: a paired device names files it cannot see.
    if (caller?.kind === 'paired-device') {
      throw new InvalidArgumentError('Import a bot from the computer that holds its bundle.')
    }
    try {
      return await importBotTransplant(transplantDeps(context), bundlePath, dryRun === true)
    } catch (error) {
      if (error instanceof BotTransplantImportError) {
        throw new InvalidArgumentError(error.message)
      }
      throw error
    }
  }
})
