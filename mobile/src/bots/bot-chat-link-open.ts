// An agent's `[words](chat:<id>)` link on the phone, read as desktop's openBotChatLink reads it: the
// host resolves the chat id (which a rename or /clear keeps) to the session to show and gives its tab
// back; `chat:home` is the bot's Home Chat. A link naming no bot opens a chat of this route's bot.
import * as z from 'zod'
import { BOT_HOME_CHAT, type BotChatReference } from '../../../src/shared/bots/bot-chat-references'
import type { Translate } from '../i18n/mobile-i18n'
import { getUiIntlLocale } from '../i18n/ui-intl-locale'
import { readHostMethodReply } from '../host-screen/sidebar-feed/host-sidebar-feed-operations'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { bindDeferredRpcOperation, defineRpcOperation } from '../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../transport/rpc/rpc-operation-result-reader'
import {
  botLinkOpenFailureLine,
  botLinkUnreachableLine,
  botLinkUpdateNeededLine
} from './bot-link-copy'

const chatOpen = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'bots.chats.open-or-skip',
    method: 'bots.chats.open',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('bot-chat-opened', z.looseObject({ sessionId: z.string().min(1) }))
  })
)

type LinkBot = { id: string; chatSessionId?: string | null }

/** Where a chat link opens: this route's Home Chat tab, a session on this route, a session on another
 *  listed bot's Home, or the line that says why it can't. */
export type BotChatLinkTarget<B> =
  | { kind: 'home' }
  | { kind: 'here'; sessionId: string }
  | { kind: 'elsewhere'; bot: B; sessionId: string }
  | { kind: 'failed'; line: string }

export function botChatLinkMissingLine(t: Translate): string {
  return t(
    'bots.link.chatMissing',
    'That chat isn’t available. It may have been deleted, or it belongs to another agent.'
  )
}

function botChatLinkNoAgentLine(t: Translate): string {
  return t(
    'bots.link.chatNoAgent',
    'This chat link names no agent. Open it from that agent’s chats, or copy the link again.'
  )
}

type ChatOpenFailure = 'missing' | 'older-host' | 'refused' | 'unreachable'

// A host before phones could call bots.chats.open refuses it by name (forbidden), or never had it.
const OLDER_HOST_CODES: ReadonlySet<string> = new Set(['forbidden', 'method_not_found'])

/** The session the host shows for one of `botId`'s chats, or why it showed none. */
async function openedChatSession(
  client: RpcClient,
  botId: string,
  chatId: string
): Promise<{ sessionId: string } | ChatOpenFailure> {
  try {
    const reply = await chatOpen.request(client, { bot: botId, chatId })
    if (!reply.ok) {
      const { code } = reply.error
      return code === 'invalid_argument'
        ? 'missing'
        : OLDER_HOST_CODES.has(code)
          ? 'older-host'
          : 'refused'
    }
    const answer = readHostMethodReply(reply, chatOpen.interpret)
    return answer.kind === 'answered' ? { sessionId: answer.value.sessionId } : 'refused'
  } catch {
    return 'unreachable'
  }
}

function chatOpenFailureLine(t: Translate, failure: ChatOpenFailure): string {
  switch (failure) {
    case 'missing':
      return botChatLinkMissingLine(t)
    case 'older-host':
      return botLinkUpdateNeededLine(t, [], getUiIntlLocale())
    case 'refused':
      return botLinkOpenFailureLine(t, undefined)
    case 'unreachable':
      return botLinkUnreachableLine(t, [], getUiIntlLocale())
  }
}

/**
 * Reads a chat link on `client`'s computer. `routeBot` is the bot whose Home this route is, null on any
 * other route; `hostBots` is read once needed, so a list that loaded meanwhile counts.
 */
export async function readBotChatLinkTarget<B extends LinkBot>(
  client: RpcClient,
  link: BotChatReference,
  routeBot: LinkBot | null,
  hostBots: () => readonly B[],
  t: Translate
): Promise<BotChatLinkTarget<B>> {
  const botId = link.botId ?? routeBot?.id
  if (!botId) {
    return { kind: 'failed', line: botChatLinkNoAgentLine(t) }
  }
  const here = botId === routeBot?.id
  const other = here ? null : (hostBots().find((bot) => bot.id === botId) ?? null)
  if (!here && !other) {
    return { kind: 'failed', line: botChatLinkMissingLine(t) }
  }
  if (link.chat === BOT_HOME_CHAT) {
    if (here) {
      return { kind: 'home' }
    }
    return other?.chatSessionId
      ? { kind: 'elsewhere', bot: other, sessionId: other.chatSessionId }
      : { kind: 'failed', line: botChatLinkMissingLine(t) }
  }
  const opened = await openedChatSession(client, botId, link.chat)
  if (typeof opened === 'string') {
    return { kind: 'failed', line: chatOpenFailureLine(t, opened) }
  }
  return other
    ? { kind: 'elsewhere', bot: other, sessionId: opened.sessionId }
    : { kind: 'here', sessionId: opened.sessionId }
}
