import { createContext } from 'react'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItem } from '../../../../../shared/bots/bot-items'

/** Each row's bot, for an expanded item's sections that act on it; absent outside a list. */
export const BotItemBotContext = createContext<((item: BotItem) => Bot) | null>(null)
