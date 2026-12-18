import type { CommandHandler } from '../dispatch/dispatch'
import { getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { printResult } from '../output/command-result-output'
import { callerChat } from '../automations/automation-caller-chat'
import { callBots } from './bot'

type PrPostResult = { intentId: string; githubId: string; url: string | null }

function post(kind: 'comment' | 'reply'): CommandHandler {
  return async ({ client, flags, cwd, json }) => {
    const result = await callBots<PrPostResult>(client, 'bots.pr.post', {
      ...callerChat(),
      pr: getRequiredStringFlag(flags, 'pr'),
      kind,
      text: await readTextOrFileFlag(flags, cwd, 'text', true),
      ...(kind === 'reply' ? { to: getRequiredStringFlag(flags, 'to') } : {})
    })
    printResult(result, json, (value) => `Posted ${value.url ?? value.githubId}.`)
  }
}

const status: CommandHandler = async ({ client, flags, json }) => {
  const result = await callBots<{ lines: string[] }>(client, 'bots.pr.status', {
    pr: getRequiredStringFlag(flags, 'pr')
  })
  printResult(result, json, (value) => value.lines.join('\n'))
}

export const BOT_PR_HANDLERS: Record<string, CommandHandler> = {
  'bot pr status': status,
  'bot pr comment': post('comment'),
  'bot pr reply': post('reply')
}
