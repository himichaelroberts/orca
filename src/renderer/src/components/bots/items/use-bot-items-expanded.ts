// Which rows of an items list are expanded: kept by the list, not a row, so a long group's window can
// let a row go and draw it expanded again. Kept per list for the window's life, so a list that unmounts
// (its tab left for the Project tab) shows the same rows expanded when it comes back.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { useLatestHandler } from '@/lib/use-latest-handler'
import type { BotItem } from '../../../../../shared/bots/bot-items'

const NONE: ReadonlySet<string> = new Set()
const byList = new Map<string, ReadonlySet<string>>()
const listeners = new Set<() => void>()

function setExpanded(listKey: string, uid: string, on: boolean): void {
  const current = byList.get(listKey) ?? NONE
  if (current.has(uid) === on) {
    return
  }
  const next = new Set(current)
  if (on) {
    next.add(uid)
  } else {
    next.delete(uid)
  }
  byList.set(listKey, next)
  listeners.forEach((listener) => listener())
}

/** Expands an item in its list, mounted or not: a door back to the item finds it open. */
function expandBotItem(listKey: string, uid: string): void {
  setExpanded(listKey, uid, true)
}

export function useBotItemsExpanded(listKey: string): {
  expanded: ReadonlySet<string>
  expand: (item: BotItem, on: boolean) => void
} {
  const subscribe = useCallback((listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, [])
  const expanded = useSyncExternalStore(subscribe, () => byList.get(listKey) ?? NONE)
  const expand = useLatestHandler((item: BotItem, on: boolean): void =>
    setExpanded(listKey, item.uid, on)
  )
  return { expanded, expand }
}

const pendingReveal = new Map<string, number>()

/** Expands the item and has its list scroll to it once the list next draws it. */
export function revealExpandedBotItem(
  listKey: string,
  item: { uid: string; number: number }
): void {
  pendingReveal.set(listKey, item.number)
  expandBotItem(listKey, item.uid)
}

/** Scrolls a pending item into view once its row is drawn; `items` changing retries after a read lands. */
export function useRevealExpandedBotItem(
  listKey: string,
  list: React.RefObject<HTMLElement | null>,
  items: readonly unknown[]
): void {
  useEffect(() => {
    const number = pendingReveal.get(listKey)
    const row =
      number === undefined ? null : list.current?.querySelector(`[data-bot-item="${number}"]`)
    if (row) {
      pendingReveal.delete(listKey)
      row.scrollIntoView({ block: 'nearest' })
    }
  }, [listKey, list, items])
}
