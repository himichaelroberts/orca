// Which rows of an items list are expanded: kept by the list, not a row, so a long group's window can
// let a row go and draw it expanded again.
import { useState } from 'react'
import { useLatestHandler } from '@/lib/use-latest-handler'
import type { BotItem } from '../../../../../shared/bots/bot-items'

export function useBotItemsExpanded(): {
  expanded: ReadonlySet<string>
  expand: (item: BotItem, on: boolean) => void
} {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const expand = useLatestHandler((item: BotItem, on: boolean): void => {
    setExpanded((current) => {
      if (current.has(item.uid) === on) {
        return current
      }
      const next = new Set(current)
      if (on) {
        next.add(item.uid)
      } else {
        next.delete(item.uid)
      }
      return next
    })
  })
  return { expanded, expand }
}
