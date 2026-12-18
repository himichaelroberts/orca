import type { CommandHandler } from '../dispatch/dispatch'
import { getPresentStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { readTextOrFileFlag } from '../arguments/command-body-input'
import { printResult } from '../output/command-result-output'
import { callerChat } from '../automations/automation-caller-chat'
import { RuntimeClientError } from '../runtime/connection/types'
import { callBots } from './bot'

type PrPostResult = { intentId: string; githubId: string; url: string | null }

const REVIEW_EVENTS = ['COMMENT', 'APPROVE', 'REQUEST_CHANGES'] as const

function post(kind: 'comment' | 'reply' | 'review'): CommandHandler {
  return async ({ client, flags, cwd, json }) => {
    const event = getPresentStringFlag(flags, 'event')?.toUpperCase()
    if (event !== undefined && !REVIEW_EVENTS.some((entry) => entry === event)) {
      throw new RuntimeClientError(
        'invalid_argument',
        '--event is COMMENT, APPROVE or REQUEST_CHANGES'
      )
    }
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
