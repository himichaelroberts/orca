// The agent runs an item's Stats draw on its bar and list: linked workers and the bot's own turns.
import type { Translate } from '@/i18n/use-translate'
import type { BotItemStats } from '../../../../../shared/bots/bot-item-timeline'

export const WORKER_FILL = 'bg-foreground/60'
export const BOT_TURN_FILL = 'bg-foreground/30'

/** Linked workers' runs, then the bot's own turns, as the bar and the breakdown draw them. */
export function agentRuns(stats: BotItemStats, t: Translate) {
  return [
    ...stats.workers.map((worker) => ({
      key: worker.dispatchId,
      label:
        [worker.agent, worker.title].filter(Boolean).join(' · ') ||
        t('bots.items.stats.worker', 'Worker'),
      fill: WORKER_FILL,
      ...worker
    })),
    ...stats.botTurns.map((turn) => ({
      key: `${turn.chatId}-${turn.turnId}`,
      label: t('bots.items.stats.botTurn', 'Bot turn'),
      fill: BOT_TURN_FILL,
      ...turn
    }))
  ]
}
