import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getPresentStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { callerChat } from '../automations/automation-caller-chat'
import {
  formatBotInstructions,
  type BotEffectiveInstructions
} from '../../shared/bots/bot-shared-instructions'
import { callBots, findBot } from './bot'

export type BotLinkResult = {
  bot: { id: string; name: string }
  project: { id: string; name: string }
  changed: boolean
  skillProjects: string[]
}

export function formatBotLink(result: BotLinkResult, linking: boolean): string {
  const { bot, project, changed } = result
  if (!changed) {
    return linking
      ? `${project.name} was already linked to ${bot.name}.`
      : `${project.name} was not linked to ${bot.name}.`
  }
  return linking
    ? `Linked ${project.name} to ${bot.name} (${result.skillProjects.length} linked). Its skills and .agents/INSTRUCTIONS.md reach ${bot.name}'s running chats on their next turn.`
    : `Unlinked ${project.name} from ${bot.name}. Its running chats hear on their next turn that it no longer applies.`
}

async function botParams(flags: HandlerContext['flags'], client: HandlerContext['client']) {
  const selector = getPresentStringFlag(flags, 'bot')
  const botId = selector ? (await findBot(client, selector)).id : undefined
  return { ...callerChat(), ...(botId ? { botId } : {}) }
}

function linkHandler(linking: boolean): CommandHandler {
  return async ({ flags, client, json }) => {
    const project = getRequiredStringFlag(flags, 'project')
    const result = await callBots<BotLinkResult>(
      client,
      linking ? 'bots.skillProjects.link' : 'bots.skillProjects.unlink',
      { ...(await botParams(flags, client)), project }
    )
    printResult(result, json, (value) => formatBotLink(value, linking))
  }
}

export const BOT_INSTRUCTIONS_HANDLERS: Record<string, CommandHandler> = {
  'bot instructions': async ({ flags, client, json }) => {
    const result = await callBots<BotEffectiveInstructions>(
      client,
      'bots.instructions',
      await botParams(flags, client)
    )
    printResult(result, json, (value) => formatBotInstructions(value, flags.has('sources')))
  },
  'bot link': linkHandler(true),
  'bot unlink': linkHandler(false)
}
