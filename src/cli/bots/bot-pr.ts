import type { CommandHandler } from '../dispatch/dispatch'
import { getPresentStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { printResult } from '../output/command-result-output'
import { callerChat } from '../automations/automation-caller-chat'
import { callBots } from './bot'

type PrPostResult = { intentId: string; githubId: string; url: string | null }

function post(kind: 'comment' | 'reply' | 'review'): CommandHandler {
  return async ({ client, flags, cwd, json }) => {
    // Orca refuses anything but COMMENT itself, so the refusal reads the same from every caller.
    const event = getPresentStringFlag(flags, 'event')?.toUpperCase()
    const result = await callBots<PrPostResult>(client, 'bots.pr.post', {
      ...callerChat(),
      pr: getRequiredStringFlag(flags, 'pr'),
      kind,
      text: await readTextOrFileFlag(flags, cwd, 'text', true),
      ...(kind === 'reply' ? { to: getRequiredStringFlag(flags, 'to') } : {}),
      ...(event ? { event } : {})
    })
    printResult(result, json, (value) => `Posted ${value.url ?? value.githubId}.`)
  }
}

export const BOT_PR_HANDLERS: Record<string, CommandHandler> = {
  'bot pr comment': post('comment'),
  'bot pr reply': post('reply'),
  'bot pr review': post('review')
}
