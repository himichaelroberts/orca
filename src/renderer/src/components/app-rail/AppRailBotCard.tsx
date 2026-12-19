import React, { useEffect, useMemo, useRef } from 'react'
import { AgentWorkingSpinner } from '@/components/agent/status/AgentWorkingSpinner'
import { AttentionDot } from '@/components/bots/AttentionDot'
import { BotChatStatusSlot, useBotChatLabel } from '@/components/bots/BotChatOriginIcon'
import { openWorkspaceChatRow } from '@/components/bots/bot-session-open'
import { useBotChatTree } from '@/components/bots/use-bot-chat-tree'
import { useTranslate } from '@/i18n/use-translate'
import { botSidebarListedChats } from '../../../../shared/bots/bot-sidebar-chat-groups'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import type { Bot } from '../../../../shared/bot-types'
import { navigateFromRail, returnToTerminalView } from './app-rail-navigation'
import { useAppStore } from '@/store'

/** An avatar's card: Home Chat, then the side chats the sidebar lists, each with what it is doing. Reads the bot's
 *  chats only while open. */
export function AppRailBotCard({
  bot,
  needsYou,
  focusFirstRow,
  onPicked,
  onBack
}: {
  bot: Bot
  needsYou: number
  /** Opened from the keyboard: focus moves to the first row as soon as the chats are read. */
  focusFirstRow: boolean
  onPicked: () => void
  onBack: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const tree = useBotChatTree(bot)
  const chats = useMemo(() => {
    const listed = botSidebarListedChats(tree.chats)
    return [
      ...listed.filter((chat) => chat.origin === 'home'),
      ...listed.filter((chat) => chat.origin !== 'home')
    ]
  }, [tree.chats])
  const listRef = useRef<HTMLDivElement>(null)
  const focusedRef = useRef(false)
  useEffect(() => {
    if (!focusFirstRow || focusedRef.current || chats.length === 0) {
      return
    }
    focusedRef.current = true
    listRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [focusFirstRow, chats.length])
  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onBack()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return
    }
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    const active = document.activeElement
    const index = active instanceof HTMLElement ? items.indexOf(active) : -1
    const next = event.key === 'ArrowDown' ? index + 1 : index - 1
    event.preventDefault()
    items[(next + items.length) % items.length]?.focus()
  }
  return (
    <div className="p-1" onKeyDown={moveFocus}>
      <div className="flex min-w-0 items-baseline gap-1.5 px-2 pt-1 pb-1.5">
        <span className="truncate text-xs font-semibold">{bot.name}</span>
        {needsYou > 0 ? (
          <span className="shrink-0 text-2xs text-status-warning-text">
            {t('bots.connectors.needYou', '{{count}} need you', {
              count: needsYou,
              defaultValue_one: '{{count}} needs you'
            })}
          </span>
        ) : null}
      </div>
      {chats.length === 0 ? (
        <div className="px-2 pb-1.5 text-xs text-muted-foreground">
          {tree.landed
            ? t('appRail.bots.noChats', 'No open chats')
            : t('appRail.bots.loadingChats', 'Loading chats…')}
        </div>
      ) : (
        <div ref={listRef} className="max-h-80 overflow-y-auto scrollbar-sleek">
          {chats.map((chat) => (
            <AppRailBotCardRow
              key={chat.chatId}
              chat={chat}
              onOpen={() => {
                onPicked()
                navigateFromRail(() => {
                  returnToTerminalView(useAppStore)
                  openWorkspaceChatRow(bot, chat)
                })
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function AppRailBotCardRow({
  chat,
  onOpen
}: {
  chat: BotChatTreeChat
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const title =
    chat.origin === 'home' && !chat.homeOf ? t('bots.chats.home', 'Home Chat') : chat.title
  const label = useBotChatLabel(chat, title)
  const waiting = chat.live === 'needs-you'
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-label={
        chat.runningTotal > 0
          ? `${label} · ${t('bots.chats.runningCount', '{{count}} running', { count: chat.runningTotal })}`
          : label
      }
      className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-left text-xs outline-none hover:bg-accent focus-visible:bg-accent"
      onClick={onOpen}
    >
      <BotChatStatusSlot chat={chat} />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {waiting ? (
        <span className="flex shrink-0 items-center gap-1 text-2xs text-status-warning-text">
          <AttentionDot />
          {t('sidebar.cardSlot.needsYou', 'Needs you')}
        </span>
      ) : chat.runningTotal > 0 ? (
        <span className="flex shrink-0 items-center gap-1 text-2xs text-muted-foreground tabular-nums">
          <AgentWorkingSpinner size={10} />
          {t('bots.chats.runningCount', '{{count}} running', { count: chat.runningTotal })}
        </span>
      ) : chat.unread ? (
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-foreground/60" />
      ) : null}
    </button>
  )
}
