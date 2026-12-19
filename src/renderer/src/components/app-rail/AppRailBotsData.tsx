import { useEffect, useMemo } from 'react'
import { useBotSectionModel } from '@/components/bots/use-bot-section-model'
import { botSidebarEntryKey } from '@/components/bots/bot-sidebar-entry-keys'
import { botPreviewSignal } from '../../../../shared/bots/bot-collapsed-preview'
import type { RailBot } from './app-rail-bots'

/** Reads the Bots section's bots, in its order, for the rail's avatars; renders nothing. Lazy, so the rail's own
 *  chunk never carries the bot catalog. */
export default function AppRailBotsData({
  onChange
}: {
  onChange: (bots: readonly RailBot[]) => void
}): null {
  const { savedFacts, entries } = useBotSectionModel()
  const rows = useMemo(() => {
    const factByKey = new Map(savedFacts.map((fact) => [botSidebarEntryKey(fact.bot), fact]))
    return entries.flatMap((entry): RailBot[] => {
      const fact = factByKey.get(entry.id)
      if (!fact) {
        return []
      }
      const signal = botPreviewSignal(fact)
      return [
        {
          key: entry.id,
          bot: fact.bot,
          attention: signal === 'attention',
          working: signal === 'working',
          unread: fact.unread,
          hostDown: fact.hostDown
        }
      ]
    })
  }, [savedFacts, entries])
  useEffect(() => onChange(rows), [rows, onChange])
  useEffect(() => () => onChange([]), [onChange])
  return null
}
