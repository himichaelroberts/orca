import { describe, expect, it } from 'vitest'
import { routeMarkdownHref } from './markdown-href-routing'

const ID = 'chat_fixture_0001'

describe('routeMarkdownHref', () => {
  it('routes chat links as desktop chat reads them, and items and web links as before', () => {
    expect(routeMarkdownHref(`chat:${ID}`)).toEqual({ kind: 'chat', chat: { chat: ID } })
    expect(routeMarkdownHref('chat:home')).toEqual({ kind: 'chat', chat: { chat: 'home' } })
    expect(routeMarkdownHref(`chat:${ID}?bot=bot_fixture`)).toEqual({
      kind: 'chat',
      chat: { chat: ID, botId: 'bot_fixture' }
    })
    expect(routeMarkdownHref('item:12')).toEqual({ kind: 'item', number: 12 })
    expect(routeMarkdownHref('https://example.com/a')).toEqual({
      kind: 'web',
      url: 'https://example.com/a'
    })
  })

  it('never routes a malformed chat target anywhere', () => {
    for (const href of ['chat:', 'chat:short', `chat:${ID}?bot=a/b`, 'chat:../../etc/passwd']) {
      expect(routeMarkdownHref(href).kind).toBe('none')
    }
  })
})
