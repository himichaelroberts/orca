import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { CloudOff } from 'lucide-react'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { BotPreviewPip } from '@/components/bots/bot-preview-indicators'
import { readBotItemsNeedingOwner, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Bot } from '../../../../shared/bot-types'
import { APP_RAIL_ITEM_ATTRIBUTE, type AppRailItemId } from './AppRailButton'
import { AppRailBotCard } from './AppRailBotCard'
import { useEdgeHoldOpen } from '../edge-auto-hide/edge-hold-registry'
import { openRailBot } from './app-rail-bot-open'
import {
  RAIL_BOT_CARD_CLOSE_DELAY_MS,
  RAIL_BOT_CARD_OPEN_DELAY_MS,
  RAIL_BOT_CARD_SWAP_DELAY_MS,
  railBotItemId,
  type RailBot
} from './app-rail-bots'

type CardState = { key: string; keyboard: boolean } | null

/** The bot avatars between the rail's groups. One card at a time: 1.2 s of hover opens it, then 150 ms swaps it. */
export default function AppRailBotsGroup({
  bots,
  tabStopItem
}: {
  bots: readonly RailBot[]
  tabStopItem: AppRailItemId
}): React.JSX.Element | null {
  const [card, setCard] = useState<CardState>(null)
  const openTimerRef = useRef<number | null>(null)
  const closeTimerRef = useRef<number | null>(null)
  const cardRef = useRef<CardState>(null)
  useLayoutEffect(() => {
    cardRef.current = card
  })
  const activeHome = useAppStore((s) => (s.activeView === 'terminal' ? s.activeWorktreeId : null))

  const clearTimers = useCallback(() => {
    for (const timer of [openTimerRef, closeTimerRef]) {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [])
  useEffect(() => clearTimers, [clearTimers])
  // A drag anywhere (text, tabs, files) is never a request for a card.
  useEffect(() => {
    const cancel = (): void => {
      clearTimers()
      setCard(null)
    }
    window.addEventListener('dragstart', cancel, true)
    return () => window.removeEventListener('dragstart', cancel, true)
  }, [clearTimers])
  if (card && !bots.some((row) => row.key === card.key)) {
    setCard(null)
  }

  const scheduleClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null
      // A card opened from the keyboard stays until Esc, ← or focus leaves it.
      if (!cardRef.current?.keyboard) {
        setCard(null)
      }
    }, RAIL_BOT_CARD_CLOSE_DELAY_MS)
  }, [])
  const keepOpen = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
  }, [])

  if (bots.length === 0) {
    return null
  }
  return (
    <div
      data-app-rail-bots=""
      // The divider separates the bots from the pages above; its spacing is budgeted as one rail slot.
      className="flex flex-col items-center gap-3.5 border-t border-worktree-sidebar-border pt-3.5"
    >
      {bots.map((row) => (
        <AppRailBotAvatar
          key={row.key}
          row={row}
          current={activeHome === folderWorkspaceKey(row.bot.folderWorkspaceId)}
          tabStop={tabStopItem === railBotItemId(row.key)}
          card={card?.key === row.key ? card : null}
          onPointerEnter={(event) => {
            // A drag (selection, resize, tab) that crosses the rail is not a request for the card.
            if (event.buttons !== 0) {
              return
            }
            keepOpen()
            if (openTimerRef.current !== null) {
              window.clearTimeout(openTimerRef.current)
            }
            if (cardRef.current?.key === row.key) {
              return
            }
            openTimerRef.current = window.setTimeout(
              () => {
                openTimerRef.current = null
                setCard({ key: row.key, keyboard: false })
              },
              cardRef.current ? RAIL_BOT_CARD_SWAP_DELAY_MS : RAIL_BOT_CARD_OPEN_DELAY_MS
            )
          }}
          onPointerLeave={() => {
            if (openTimerRef.current !== null) {
              window.clearTimeout(openTimerRef.current)
              openTimerRef.current = null
            }
            if (cardRef.current) {
              scheduleClose()
            }
          }}
          onCardPointerEnter={keepOpen}
          onCardPointerLeave={scheduleClose}
          onOpenCard={(keyboard) => {
            clearTimers()
            setCard({ key: row.key, keyboard })
          }}
          onCloseCard={() => {
            clearTimers()
            setCard(null)
          }}
        />
      ))}
    </div>
  )
}

function useItemsNeedingOwner(bot: Bot): number {
  const read = (): number => readBotItemsNeedingOwner(bot) ?? 0
  return useSyncExternalStore(subscribeToBotChanges, read, read)
}

function AppRailBotAvatar({
  row,
  current,
  tabStop,
  card,
  onPointerEnter,
  onPointerLeave,
  onCardPointerEnter,
  onCardPointerLeave,
  onOpenCard,
  onCloseCard
}: {
  row: RailBot
  current: boolean
  tabStop: boolean
  card: CardState
  onPointerEnter: (event: React.PointerEvent) => void
  onPointerLeave: () => void
  onCardPointerEnter: () => void
  onCardPointerLeave: () => void
  onOpenCard: (keyboard: boolean) => void
  onCloseCard: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { bot } = row
  const needsYou = useItemsNeedingOwner(bot)
  const [tooltipOpen, setTooltipOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const buttonId = `app-rail-bot-${row.key.replace(/[^A-Za-z0-9_-]/g, '_')}`
  const open = card !== null
  // The card is portaled, so it reads as "pointer left" to an auto-hidden rail; hold the rail out while it shows.
  useEdgeHoldOpen('rail', open)
  const status = [
    needsYou > 0
      ? t('bots.connectors.needYou', '{{count}} need you', {
          count: needsYou,
          defaultValue_one: '{{count}} needs you'
        })
      : row.attention
        ? t('sidebar.cardSlot.needsYou', 'Needs you')
        : null,
    row.working ? t('sidebar.cardSlot.working', 'Working') : null,
    row.unread ? t('bots.chats.unread', 'Unread') : null,
    row.hostDown ? t('bots.new.validation.computerOffline', 'Offline') : null
  ].filter(Boolean)
  const label = [bot.name, ...status].join(' · ')
  const showsCount = needsYou > 0 && !row.hostDown
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onCloseCard()
        }
      }}
    >
      <Tooltip open={tooltipOpen && !open} onOpenChange={setTooltipOpen}>
        <TooltipTrigger asChild>
          <PopoverAnchor asChild>
            <button
              ref={buttonRef}
              id={buttonId}
              type="button"
              {...{ [APP_RAIL_ITEM_ATTRIBUTE]: railBotItemId(row.key) }}
              tabIndex={tabStop ? 0 : -1}
              aria-label={label}
              aria-current={current ? 'page' : undefined}
              // The rail's auto-hide holds itself out while an [aria-haspopup][aria-expanded=true] is inside it.
              aria-haspopup="menu"
              aria-expanded={open}
              data-app-rail-bot-state={
                row.hostDown
                  ? 'down'
                  : row.attention
                    ? 'attention'
                    : row.working
                      ? 'working'
                      : 'idle'
              }
              className={cn(
                'relative flex size-7 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-muted-foreground focus-visible:ring-offset-1 focus-visible:ring-offset-worktree-sidebar',
                current &&
                  'ring-2 ring-worktree-sidebar-foreground/40 ring-offset-1 ring-offset-worktree-sidebar'
              )}
              onPointerEnter={onPointerEnter}
              onPointerLeave={onPointerLeave}
              onClick={() => {
                onCloseCard()
                openRailBot(bot)
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || (event.key === 'F10' && event.shiftKey)) {
                  event.preventDefault()
                  onOpenCard(true)
                }
              }}
            >
              <BotAvatar
                bot={bot}
                className={cn('size-6 rounded-full', row.hostDown && 'opacity-50 grayscale')}
              />
              {showsCount ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-status-warning px-0.5 text-[9px] leading-none font-semibold text-status-warning-foreground ring-2 ring-worktree-sidebar tabular-nums"
                >
                  {needsYou > 9 ? '9+' : needsYou}
                </span>
              ) : row.attention && !row.hostDown ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full bg-status-warning ring-2 ring-worktree-sidebar"
                />
              ) : null}
              {row.hostDown ? (
                <span
                  aria-hidden
                  className="pointer-events-none absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full bg-worktree-sidebar text-muted-foreground"
                >
                  <CloudOff className="size-2.5" />
                </span>
              ) : (
                <BotPreviewPip signal={row.working ? 'working' : null} />
              )}
            </button>
          </PopoverAnchor>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={6}>
          {label}
        </TooltipContent>
      </Tooltip>
      {open ? (
        <PopoverContent
          side="right"
          align="start"
          sideOffset={8}
          className="w-64"
          role="menu"
          aria-labelledby={buttonId}
          data-app-rail-bot-card=""
          onOpenAutoFocus={(event) => {
            // Hover never takes focus from the terminal or editor; a keyboard open focuses the first row once it lands.
            event.preventDefault()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (card?.keyboard) {
              buttonRef.current?.focus()
            }
          }}
          onPointerEnter={onCardPointerEnter}
          onPointerLeave={onCardPointerLeave}
        >
          <AppRailBotCard
            bot={bot}
            needsYou={needsYou}
            focusFirstRow={card?.keyboard === true}
            onPicked={onCloseCard}
            onBack={() => {
              onCloseCard()
              buttonRef.current?.focus()
            }}
          />
        </PopoverContent>
      ) : null}
    </Popover>
  )
}
