// A `[words](chat:<id>)` link: that chat of the bot, its tab given back if Orca closed it, shown and
// focused with its history; `chat:home` is the bot's Home Chat. A link naming no bot opens a chat of
// the bot whose chat shows it.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import type { Bot } from '../../../shared/bot-types'
import { BOT_HOME_CHAT, type BotChatReference } from '../../../shared/bots/bot-chat-references'
import { resolveBotLink } from '../../../shared/bots/bot-link-resolution'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { activateAiVaultStructuredSession } from './agent-session/open/activate-ai-vault-structured-session'
import { refreshBots } from './bot-catalog'
import { openBotHomeTab } from './bot-home-open'
import { botHostTarget, callBotRpc } from './bot-hosts'
import { botLinkHostAnswers, sayNotOpened, sayUnreachable } from './bot-link-open'
import { revealBotChat } from './bot-chat-reveal'
import {
  cancelPendingBotThreadOpen,
  runBotThreadOpen
} from './agent-session/open/bot-thread-open-lifecycle'
import { withBotThreadOpenNavigation } from './agent-session/open/bot-thread-open-navigation'

type BotMatch = { hostId: ExecutionHostId; bot: Bot }

/** Why `bots.chats.open` opened nothing: the host refused the id (`missing`), or never answered. */
export function botChatOpenFailure(error: unknown): 'missing' | 'unreachable' {
  return error instanceof RuntimeRpcCallError && error.code === 'invalid_argument'
    ? 'missing'
    : 'unreachable'
}

function sayChatMissing(): void {
  toast.error(
    translate(
      'bots.chatLink.missing',
      "That chat isn't available. It may have been deleted, or it belongs to another agent."
    )
  )
}

function sayNoAgent(): void {
  toast.error(
    translate(
      'bots.chatLink.noAgent',
      "This chat link names no agent. Open it from that agent's chats, or copy the link again."
    )
  )
}

/** Gives the chat its tab back on the bot's computer and names the session to show; null says why. */
async function openedChatSession(bot: Bot, chatId: string): Promise<string | null> {
  try {
    const opened = await callBotRpc<{ sessionId: string }>(bot, 'bots.chats.open', {
      bot: bot.id,
      chatId
    })
    return opened.sessionId
  } catch (error) {
    if (botChatOpenFailure(error) === 'missing') {
      sayChatMissing()
    } else {
      sayUnreachable([bot.hostId])
    }
    return null
  }
}

/** The bot a link names, on whichever computer lists it; null after saying why it can't open. */
async function linkedBot(botId: string, signal: AbortSignal): Promise<BotMatch | null> {
  await refreshBots()
  if (signal.aborted) {
    return null
  }
  const resolution = resolveBotLink(botId, botLinkHostAnswers())
  if (resolution.kind === 'open') {
    return resolution.match
  }
  if (resolution.kind === 'missing') {
    sayChatMissing()
  } else {
    sayNotOpened(resolution)
  }
  return null
}

/** The bot a link opens a chat of: the one it names, else the one whose chat shows it. */
function linkMatch(
  link: BotChatReference,
  home: Bot | null,
  signal: AbortSignal
): Promise<BotMatch | null> {
  // The chat it shows is that bot's own: no other computer's catalog needs reading.
  return link.botId && link.botId !== home?.id
    ? linkedBot(link.botId, signal)
    : Promise.resolve(home && { hostId: home.hostId, bot: home })
}

/** Opens a chat link; `home` is the bot whose chat shows it, null in any other chat. */
export async function openBotChatLink(link: BotChatReference, home: Bot | null): Promise<void> {
  if (!link.botId && !home) {
    sayNoAgent()
    return
  }
  if (link.chat === BOT_HOME_CHAT) {
    // Home has its own open, which supersedes any pending one and explains its own failures.
    cancelPendingBotThreadOpen()
    const match = await linkMatch(link, home, new AbortController().signal)
    if (match) {
      await openBotHomeTab(match.bot)
    }
    return
  }
  const key = JSON.stringify([link.botId ?? [home?.hostId, home?.id], 'chat', link.chat])
  await runBotThreadOpen(key, (signal) =>
    withBotThreadOpenNavigation(signal, async (navigate) => {
      const match = await linkMatch(link, home, signal)
      if (!match || signal.aborted) {
        return
      }
      if (match.hostId !== LOCAL_EXECUTION_HOST_ID) {
        await revealBotChat(
          match,
          signal,
          navigate,
          () => openedChatSession(match.bot, link.chat),
          () => openBotChatLink(link, home)
        )
        return
      }
      // This app's own chat: the path every session list uses, which reveals and focuses its tab.
      const sessionId = await openedChatSession(match.bot, link.chat)
      if (sessionId && !signal.aborted) {
        await activateAiVaultStructuredSession(
          {
            structuredSession: {
              workspaceId: folderWorkspaceKey(match.bot.folderWorkspaceId),
              sessionId
            }
          },
          undefined,
          botHostTarget(LOCAL_EXECUTION_HOST_ID)
        )
      }
    })
  )
}
