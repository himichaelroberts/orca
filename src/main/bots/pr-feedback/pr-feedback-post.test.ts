import { describe, expect, it } from 'vitest'
import { memoryBotItemsRemote } from '../../runtime/rpc/methods/orchestration/messaging/bot-recipient.test-fixture'
import { BotItemsStore } from '../bot-items-store'
import { AGENT_REVIEW_REFUSAL, postPrFeedback, type PrPostInput } from './pr-feedback-post'

const T0 = Date.parse('2026-11-02T10:00:00Z')

describe('an agent post on a pull request', () => {
  it('refuses any review, whatever its event, before anything is recorded or sent', async () => {
    const intents = memoryBotItemsRemote(BotItemsStore.open(':memory:'))
    const writes: string[][] = []
    const asks: Partial<PrPostInput>[] = [
      { kind: 'review' },
      ...['COMMENT', 'APPROVE', 'REQUEST_CHANGES'].map((event) => ({
        kind: 'review' as const,
        event
      })),
      { kind: 'comment', event: 'APPROVE' }
    ]
    for (const [i, ask] of asks.entries()) {
      const post = postPrFeedback(
        {
          intents,
          write: async (args) => {
            writes.push(args)
            return { id: 77, html_url: 'https://github.com/acme/widgets/pull/7' }
          },
          now: () => T0,
          reconcile: () => undefined,
          newId: () => `intent-${i}`
        },
        {
          botId: 'bot-1',
          chatId: 'chat-1',
          subject: 'acme/widgets#7',
          kind: 'comment',
          body: 'Looks fine to me.',
          ...ask
        }
      )
      await expect(post).rejects.toThrow(AGENT_REVIEW_REFUSAL)
      expect(await intents.prIntentGet(`intent-${i}`)).toBeNull()
    }
    expect(writes).toEqual([])
  })
})
