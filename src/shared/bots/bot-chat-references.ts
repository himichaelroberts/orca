// The link to one of a bot's chats (`[words](chat:<id>)`), the id `orca bot chats` prints, which a
// rename or /clear keeps. `chat:home` is the bot's Home Chat, whichever chat that is now. A copied link
// names its bot (`?bot=<id>`) so it opens outside that bot's chats too.
import { botLinkWords } from './bot-item-references'
import { BOT_CHAT_ID_PREFIX } from './bot-chat-row'
import { isOrcaSessionId } from '../agent-session/identity/orca-session-address'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../agent-session/identity/orca-session-address-prefix'

export const BOT_HOME_CHAT = 'home'

const BOT_ID = /^[A-Za-z0-9_-]{1,128}$/

/** A chat link's destination: `home`, or a chat's bare Orca session id; `botId` when it names its bot. */
export type BotChatReference = { chat: string; botId?: string }

/** The link target for a chat, `chat:<id>` or `chat:home`, `?bot=<id>` when given; null for any other id. */
export function botChatTarget(chatId: string, botId?: string): string | null {
  const chat = chatOf(chatId.trim())
  if (!chat || (botId !== undefined && !BOT_ID.test(botId))) {
    return null
  }
  return `${BOT_CHAT_ID_PREFIX}${chat}${botId ? `?bot=${botId}` : ''}`
}

/** The link an agent or a copy writes for a chat; null when `chatId` names no chat. */
export function botChatReference(words: string, chatId: string, botId?: string): string | null {
  const target = botChatTarget(chatId, botId)
  return target ? `[${botLinkWords(words) || 'chat'}](${target})` : null
}

/** What a `chat:` link target names, else null. */
export function parseBotChatTarget(target: string | null | undefined): BotChatReference | null {
  if (!target?.startsWith(BOT_CHAT_ID_PREFIX)) {
    return null
  }
  const [path, query, ...rest] = target.slice(BOT_CHAT_ID_PREFIX.length).split('?')
  const chat = rest.length === 0 ? chatOf(path) : null
  if (!chat) {
    return null
  }
  if (query === undefined) {
    return { chat }
  }
  const botId = /^bot=(.+)$/.exec(query)?.[1]
  return botId && BOT_ID.test(botId) ? { chat, botId } : null
}

/** `home`, or the bare session id of `<id>`, `chat:<id>` or `orca_session_id:<id>`. */
function chatOf(id: string): string | null {
  const unprefixed = id.startsWith(BOT_CHAT_ID_PREFIX) ? id.slice(BOT_CHAT_ID_PREFIX.length) : id
  if (unprefixed === BOT_HOME_CHAT) {
    return BOT_HOME_CHAT
  }
  const bare = unprefixed.startsWith(ORCA_SESSION_ADDRESS_PREFIX)
    ? unprefixed.slice(ORCA_SESSION_ADDRESS_PREFIX.length)
    : unprefixed
  return isOrcaSessionId(bare) ? bare : null
}
