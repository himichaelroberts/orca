import { describe, expect, it } from 'vitest'
import { botChatReference, parseBotChatTarget } from './bot-chat-references'

const ID = 'chat_fixture_0001'

describe('bot chat links', () => {
  it('round-trips a chat id and its bot through the link it writes', () => {
    const link = botChatReference('Plan [v2]\nreview', `orca_session_id:${ID}`, 'bot_fixture')
    expect(link).toBe(`[Plan (v2) review](chat:${ID}?bot=bot_fixture)`)
    const target = /\]\((.*)\)$/.exec(link ?? '')?.[1]
    expect(parseBotChatTarget(target)).toEqual({ chat: ID, botId: 'bot_fixture' })
  })

  it('reads every spelling of an id the CLI and Copy menus print as the same bare id', () => {
    for (const target of [`chat:${ID}`, `chat:orca_session_id:${ID}`, `chat:chat:${ID}`]) {
      expect(parseBotChatTarget(target)).toEqual({ chat: ID })
    }
    expect(parseBotChatTarget('chat:home')).toEqual({ chat: 'home' })
  })

  it('names nothing for any other target', () => {
    for (const target of [
      null,
      'item:3',
      'https://example.com',
      'chat:',
      'chat:a b',
      'chat:short',
      'chat:../../etc/passwd',
      `chat:${ID}?bot=`,
      `chat:${ID}?bot=a/b`,
      `chat:${ID}?other=x`,
      `chat:${ID}?bot=x?bot=y`
    ]) {
      expect(parseBotChatTarget(target)).toBeNull()
    }
    expect(botChatReference('words', 'not an id')).toBeNull()
  })
})
