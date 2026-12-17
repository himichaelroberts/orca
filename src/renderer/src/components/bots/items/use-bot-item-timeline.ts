// An item's timeline for its Stats section, read from its host and read again whenever the item or
// one of its linked workers changes. Null until read, and on a host too old to serve it.
import { useEffect, useState } from 'react'
import { callBotRpc, type BotRef } from '@/lib/bot-hosts'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import type { BotItemTimeline } from '../../../../../shared/bots/bot-item-timeline'

/** What re-reads the timeline: a new event on the item, or a linked worker starting or settling. */
function timelineKey(item: BotItem): string {
  const workers = item.links.flatMap((link) =>
    link.kind === 'dispatch' ? [`${link.ref}:${link.state}:${link.settledAt ?? ''}`] : []
  )
  return `${item.uid}\0${item.version}\0${item.lastEventId}\0${workers.join(',')}`
}

export function useBotItemTimeline(bot: BotRef, item: BotItem): BotItemTimeline | null {
  const [read, setRead] = useState<{ uid: string; timeline: BotItemTimeline } | null>(null)
  const key = timelineKey(item)
  const { uid } = item
  useEffect(() => {
    let live = true
    callBotRpc<{ timeline: BotItemTimeline }>(bot, 'bots.items.owner.timeline', {
      botId: bot.id,
      item: uid
    }).then(
      (result) => live && setRead({ uid, timeline: result.timeline }),
      // An older host has no timeline: the section stays hidden rather than showing a failure.
      () => undefined
    )
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- SAFETY: `key` names every change that re-reads, and `bot` is read by its identity.
  }, [bot.hostId, bot.id, uid, key])
  return read?.uid === uid ? read.timeline : null
}
