// `bots.items.owner.timeline`: what an item's Stats section reads, on the desktop or a teammate's panel.
import { BotItemsOwnerTimeline } from '../../../../shared/rpc-contract/bots-items-params'
import { SHARE_BY_BOT } from '../../../../shared/bots/bot-share-rpc-methods'
import { BotItemError } from '../../../bots/bot-item-error'
import { defineMethod } from '../core'
import { assertItemsOfBot, ownerActor } from './bots-items-owner-person'
import { resolveItem } from './bots-items-write-support'
import { readBotItemTimeline } from '../../../bots/bot-item-timeline-read'
import { readHostRunningBotTurn } from '../../../bots/bot-item-bot-turns'
import type { BotItemRecord } from '../../../bots/bot-items-schema'

export const BOT_ITEMS_OWNER_TIMELINE_METHOD = defineMethod({
  name: 'bots.items.owner.timeline',
  permission: 'workspace',
  share: SHARE_BY_BOT,
  params: BotItemsOwnerTimeline,
  handler: async (params, context) => {
    const actor = ownerActor(context)
    const { botItems } = context.runtime
    const store = botItems.store()
    const record = await resolveItem(store, params.item)
    assertItemsOfBot(params.botId, [record])
    const views = (rows: readonly BotItemRecord[]) => botItems.views(rows)
    const db = context.runtime.getOrchestrationDb()
    const timeline = await readBotItemTimeline(
      {
        store,
        views,
        db,
        runningTurn: readHostRunningBotTurn,
        chatLabel: (chatId) => botItems.chatLabel(record.ownerBotId, chatId),
        prEndedAt: botItems.prEndedAt,
        teammate: actor.person !== undefined
      },
      record
    )
    if (!timeline) {
      throw new BotItemError('not_found', `Item ${record.number} is gone.`)
    }
    return { timeline }
  }
})
