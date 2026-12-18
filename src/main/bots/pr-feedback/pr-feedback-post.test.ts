import { describe, expect, it } from 'vitest'
import { memoryBotItemsRemote } from '../../runtime/rpc/methods/orchestration/messaging/bot-recipient.test-fixture'
import { BotItemsStore } from '../bot-items-store'
import { AGENT_REVIEW_REFUSAL, postPrFeedback, type PrReviewEvent } from './pr-feedback-post'

const T0 = Date.parse('2026-11-02T10:00:00Z')

function poster() {
  const intents = memoryBotItemsRemote(BotItemsStore.open(':memory:'))
  const writes: string[][] = []
  const post = (event: PrReviewEvent) =>
    postPrFeedback(
      {
        intents,
        write: async (args) => {
          writes.push(args)
          return {
            id: 77,
            pull_request_review_id: 77,
            html_url: 'https://github.com/acme/widgets/pull/7'
          }
        },
        now: () => T0,
        reconcile: () => undefined,
        newId: () => `intent-${event}`
      },
      {
        botId: 'bot-1',
        chatId: 'chat-1',
        subject: 'acme/widgets#7',
        kind: 'review',
        body: 'Looks fine to me.',
        event
      }
    )
  return { intents, writes, post }
}

describe('an agent review on a pull request', () => {
  it('is refused for APPROVE and REQUEST_CHANGES before anything is recorded or sent', async () => {
    const { intents, writes, post } = poster()
    for (const event of ['APPROVE', 'REQUEST_CHANGES'] as const) {
      await expect(post(event)).rejects.toThrow(AGENT_REVIEW_REFUSAL)
      expect(await intents.prIntentGet(`intent-${event}`)).toBeNull()
    }
    expect(writes).toEqual([])
  })

  it('posts a COMMENT review, and only ever sends event=COMMENT', async () => {
    const { writes, post } = poster()
    await post('COMMENT')
    expect(writes).toHaveLength(1)
    expect(writes[0]).toContain('event=COMMENT')
    expect(writes[0].some((arg) => /event=(APPROVE|REQUEST_CHANGES)/.test(arg))).toBe(false)
  })
})
