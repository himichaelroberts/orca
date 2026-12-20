import { useCallback, useEffect, useRef } from 'react'
import { chatPaneKey } from '../../../src/shared/agent-session/view/chat-pane-address'
import type { BotChatReference } from '../../../src/shared/bots/bot-chat-references'
import { botChatLinkMissingLine, readBotChatLinkTarget } from '../bots/bot-chat-link-open'
import { readListedHostBots } from '../bots/host-bot-store'
import { botHomeWorktreeId, hostBotsKey } from '../bots/host-bots-read'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useWorkspaceExecutionHost } from '../navigation/workspace-execution-host'
import { openBotChatTab } from './bot-chat-tab-open'
import type { MobileSessionController } from './use-mobile-session-controller'
import { useOpenMobileSession } from './use-open-mobile-session'

/** Opens an agent's `chat:<id>` / `chat:home` link from this session: this bot's chat in place, another
 *  listed bot's on that bot's Home, anything else says why. A newer tap, or leaving this chat or route,
 *  drops a reply still on its way. */
export function useMobileBotChatLinkOpen(
  controller: Pick<
    MobileSessionController,
    | 'client'
    | 'hostId'
    | 'worktreeId'
    | 'routeBot'
    | 'sessionTabs'
    | 'activeSessionTabId'
    | 'switchSessionTab'
    | 'openNativeSession'
    | 'showToast'
    | 'getSendCompletionGeneration'
  >
): ((chat: BotChatReference) => void) | null {
  const executionHost = useWorkspaceExecutionHost()
  const openMobileSession = useOpenMobileSession()
  const t = useMobileTranslation()
  const latest = useRef(controller)
  useEffect(() => {
    latest.current = controller
  })
  const opens = useRef(0)
  const { client, hostId } = controller
  const open = useCallback(
    (link: BotChatReference) => {
      const now = latest.current
      if (!now.client || !hostId) {
        return
      }
      const attempt = ++opens.current
      const surface = now.getSendCompletionGeneration()
      const worktreeId = now.worktreeId
      const routeBot = now.routeBot
      const botsKey = routeBot?.hostKey ?? hostBotsKey(hostId, executionHost)
      void readBotChatLinkTarget(
        now.client,
        link,
        routeBot ? { id: routeBot.bot.id, chatSessionId: routeBot.bot.chatSessionId } : null,
        () => readListedHostBots(botsKey),
        t
      ).then((target) => {
        const current = latest.current
        if (
          attempt !== opens.current ||
          surface !== current.getSendCompletionGeneration() ||
          current.worktreeId !== worktreeId
        ) {
          return
        }
        if (target.kind === 'failed') {
          current.showToast(target.line, 2400)
          return
        }
        if (target.kind === 'elsewhere') {
          openMobileSession({
            hostId,
            executionHost,
            worktreeId: botHomeWorktreeId(target.bot),
            name: target.bot.name,
            paneKey: chatPaneKey(target.sessionId)
          })
          return
        }
        const homeChatId = current.routeBot?.bot.chatSessionId
        if (target.kind === 'home' && !homeChatId) {
          current.showToast(botChatLinkMissingLine(t), 2400)
          return
        }
        openBotChatTab(
          target.kind === 'home'
            ? { chatId: null, home: true }
            : { chatId: target.sessionId, home: false },
          {
            homeChatId,
            sessionTabs: current.sessionTabs,
            activeSessionTabId: current.activeSessionTabId,
            switchSessionTab: current.switchSessionTab,
            openNativeSession: current.openNativeSession,
            worktreeId: current.worktreeId
          }
        )
      })
    },
    [hostId, executionHost, openMobileSession, t]
  )
  return client && hostId ? open : null
}
