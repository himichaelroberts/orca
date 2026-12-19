import { toast } from 'sonner'
import { botErrorMessage } from '@/components/bots/bot-presentation'
import { openBotWorkspace } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../shared/bot-types'
import { navigateFromRail, returnToTerminalView } from './app-rail-navigation'

/** Opens the bot's Home Chat from the rail, leaving any rail page first, as Workspaces does. */
export function openRailBot(bot: Bot): void {
  navigateFromRail(() => {
    returnToTerminalView(useAppStore)
    void openBotWorkspace(bot).catch((error: unknown) => toast.error(botErrorMessage(error)))
  })
}
