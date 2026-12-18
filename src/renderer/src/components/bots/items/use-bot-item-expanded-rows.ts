// A long group's expanded rows: always drawn, each as tall as its panel measures, so the window's
// positions stay true while one is open.
import { useMemo, useState } from 'react'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { readExpandedExtras, sameExtras, type RowSizes } from './bot-item-rows-geometry'

const NO_INDEXES: readonly number[] = []
const NO_EXTRAS: ReadonlyMap<string, number> = new Map()

export function useExpandedRows(
  items: readonly BotItem[],
  expanded: ReadonlySet<string> | undefined
): {
  expandedIndexes: readonly number[]
  /** What each row adds below its line; null while none is measured. */
  extraOf: ((index: number) => number) | null
  /** Changes with the rows while one is expanded: a new read can change a panel's height. */
  content: readonly BotItem[] | null
  /** The extras read from the drawn rows, as a change to commit; null when unchanged. */
  measure: (container: HTMLElement, sizes: RowSizes) => (() => void) | null
} {
  // A row not measured yet adds nothing.
  const [extras, setExtras] = useState(NO_EXTRAS)
  const expandedIndexes = useMemo(
    () =>
      !expanded?.size
        ? NO_INDEXES
        : items.flatMap((item, index) => (expanded.has(item.uid) ? [index] : [])),
    [expanded, items]
  )
  const live = expandedIndexes.length > 0 && extras.size > 0
  const extraOf = useMemo(
    () => (live ? (index: number) => extras.get(items[index]?.uid ?? '') ?? 0 : null),
    [live, extras, items]
  )
  return {
    expandedIndexes,
    extraOf,
    content: expandedIndexes.length > 0 ? items : null,
    measure: (container, sizes) => {
      const read = expandedIndexes.length > 0 ? readExpandedExtras(container, sizes) : NO_EXTRAS
      return sameExtras(read, extras) ? null : () => setExtras(read)
    }
  }
}
