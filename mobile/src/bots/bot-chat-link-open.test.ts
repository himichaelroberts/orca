import { describe, expect, it } from 'vitest'
import { createFakeRpcClient } from '../mobile-web-shell/test-support/bridge-host-test-fakes'
import type { Translate } from '../i18n/mobile-i18n'
import { readBotChatLinkTarget } from './bot-chat-link-open'

const t: Translate = (key) => key
const ID = 'chat_fixture_0001'
const HOME_BOT = { id: 'bot_home', chatSessionId: 'session_home_live' }
const OTHER_BOT = { id: 'bot_other', name: 'Other', chatSessionId: 'session_other_home' }

async function read(
  link: Parameters<typeof readBotChatLinkTarget>[1],
  reply?: { ok: true; sessionId: string } | { ok: false; code: string },
  routeBot: typeof HOME_BOT | null = HOME_BOT
) {
  const client = createFakeRpcClient()
  const pending = readBotChatLinkTarget(client, link, routeBot, () => [OTHER_BOT], t)
  await Promise.resolve()
  const request = client.requests[0]
  if (reply && request) {
    request.resolve(
      reply.ok
        ? { id: '1', ok: true, result: { sessionId: reply.sessionId } }
        : { id: '1', ok: false, error: { code: reply.code, message: 'refused' } }
    )
  }
  return { target: await pending, request }
}

describe('readBotChatLinkTarget', () => {
  it('opens this bot’s chat as the session the host resolves the chat id to', async () => {
    const { target, request } = await read({ chat: ID }, { ok: true, sessionId: 'session_live' })
    expect(request?.method).toBe('bots.chats.open')
    expect(request?.args[1]).toEqual({ bot: 'bot_home', chatId: ID })
    expect(target).toEqual({ kind: 'here', sessionId: 'session_live' })
  })

  it('switches to this route’s Home Chat for chat:home without asking the host', async () => {
    const { target, request } = await read({ chat: 'home' })
    expect(request).toBeUndefined()
    expect(target).toEqual({ kind: 'home' })
  })

  it('opens another listed bot’s chat or Home on that bot’s route', async () => {
    expect(
      (await read({ chat: ID, botId: 'bot_other' }, { ok: true, sessionId: 'session_o' })).target
    ).toEqual({ kind: 'elsewhere', bot: OTHER_BOT, sessionId: 'session_o' })
    expect((await read({ chat: 'home', botId: 'bot_other' })).target).toEqual({
      kind: 'elsewhere',
      bot: OTHER_BOT,
      sessionId: 'session_other_home'
    })
  })

  it('says why instead of doing nothing when the chat cannot open', async () => {
    const missing = { kind: 'failed', line: 'bots.link.chatMissing' }
    expect((await read({ chat: ID }, { ok: false, code: 'invalid_argument' })).target).toEqual(
      missing
    )
    expect((await read({ chat: ID, botId: 'bot_gone' })).target).toEqual(missing)
    expect((await read({ chat: ID }, { ok: false, code: 'forbidden' })).target).toEqual({
      kind: 'failed',
      line: 'bots.link.updateNeededUnnamed'
    })
    expect((await read({ chat: ID }, { ok: false, code: 'internal_error' })).target).toEqual({
      kind: 'failed',
      line: 'bots.link.chatOpenFailedUnnamed'
    })
    expect((await read({ chat: ID }, undefined, null)).target).toEqual({
      kind: 'failed',
      line: 'bots.link.chatNoAgent'
    })
  })
})
