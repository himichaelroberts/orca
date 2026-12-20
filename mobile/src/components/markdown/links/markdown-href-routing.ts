import {
  parseBotChatTarget,
  type BotChatReference
} from '../../../../../src/shared/bots/bot-chat-references'
import { botItemReferenceNumber } from '../../../../../src/shared/bots/bot-item-references'
import { formatFileLinkLocation } from '../../../../../src/shared/file-links/file-link-location'
import { routeNativeChatHref } from '../../../../../src/shared/native-chat/file-access/native-chat-href-routing'

export type MarkdownHrefRoute =
  | { kind: 'web'; url: string }
  | { kind: 'file'; pathText: string }
  | { kind: 'item'; number: number }
  | { kind: 'chat'; chat: BotChatReference }
  | { kind: 'none' }

export function routeMarkdownHref(href: string): MarkdownHrefRoute {
  // An agent's link to its tracked work (`item:<n>`), as desktop chat reads it.
  const number = botItemReferenceNumber(href)
  if (number !== null) {
    return { kind: 'item', number }
  }
  // A link to one of a bot's chats (`chat:<id>`, `chat:home`), as desktop chat reads it.
  const chat = parseBotChatTarget(href)
  if (chat) {
    return { kind: 'chat', chat }
  }
  const route = routeNativeChatHref(href)
  if (route.kind !== 'file') {
    return route
  }
  return { kind: 'file', pathText: formatFileLinkLocation(route) }
}
