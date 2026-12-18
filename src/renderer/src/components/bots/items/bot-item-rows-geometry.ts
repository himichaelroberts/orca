// A row window's geometry: where each shown row sits, from the two row heights (one line, or two with a
// chat line) read from drawn rows.

/** A one-line row and its gap, and one that names its chat on a second line. Until a drawn row is
 *  read, their heights at the default font size; a larger font (Orca Web) makes them taller. */
export type RowSizes = { row: number; placed: number }
export const DEFAULT_ROW_SIZES: RowSizes = { row: 30, placed: 46 }

export type Geometry = {
  total: number
  offset: (index: number) => number
  height: (index: number) => number
  /** The row at `y` px into the group, clamped to the rows. */
  indexAt: (y: number) => number
}

export function uniformGeometry(count: number, { row }: RowSizes): Geometry {
  return {
    total: count * row,
    offset: (index) => index * row,
    height: () => row,
    indexAt: (y) => Math.min(Math.max(0, count - 1), Math.max(0, Math.floor(y / row)))
  }
}

/** `extra`: what an expanded row adds below its line, by index. */
export function mixedGeometry(
  tall: readonly boolean[],
  sizes: RowSizes,
  extra: (index: number) => number = () => 0
): Geometry {
  const offsets = [0]
  tall.forEach((placed, index) => {
    offsets.push(offsets.at(-1)! + (placed ? sizes.placed : sizes.row) + extra(index))
  })
  return {
    total: offsets.at(-1)!,
    offset: (index) => offsets[index] ?? 0,
    height: (index) => (offsets[index + 1] ?? 0) - (offsets[index] ?? 0),
    indexAt: (y) => {
      let low = 0
      let high = tall.length - 1
      while (low < high) {
        const middle = (low + high + 1) >> 1
        if (offsets[middle]! <= y) {
          low = middle
        } else {
          high = middle - 1
        }
      }
      return Math.max(0, low)
    }
  }
}

/** Uniform rows unless some name their chat (`tallKey`) or are expanded (`extra`). */
export function rowsGeometry(
  tallKey: string,
  count: number,
  sizes: RowSizes,
  extra: ((index: number) => number) | null
): Geometry {
  return tallKey.includes('1') || extra
    ? mixedGeometry(
        Array.from({ length: count }, (_, index) => tallKey[index] === '1'),
        sizes,
        extra ?? undefined
      )
    : uniformGeometry(count, sizes)
}

/** Which row kinds' heights have been read from a drawn row. */
export type RowSizesKnown = { row: boolean; placed: boolean }
export const NO_ROW_SIZES_KNOWN: RowSizesKnown = { row: false, placed: false }

/** Typography and scale key for cached row heights: changes only on font-size or DPI/zoom shifts. */
export function readRowSizeEnvironment(element: HTMLElement): string {
  const fontSize = getComputedStyle(element).fontSize
  const rootFontSize =
    typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).fontSize
  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio
  return `${fontSize}|${rootFontSize}|${dpr}`
}

/** Which kinds of row the drawn rows `start`..`end` include, from the rows' chat-line flags ('' when no
 *  row can have one): known without reading the page. */
function drawnRowKinds(tallKey: string, start: number, end: number): RowSizesKnown {
  if (tallKey === '') {
    return { row: end > start, placed: false }
  }
  const drawn = tallKey.slice(start, end)
  return { row: drawn.includes('0'), placed: drawn.includes('1') }
}

/** The heights of the kinds still unknown that the drawn rows (`range`) include, read as laid out;
 *  `was` for the rest. */
export function readMissingRowSizes(
  container: HTMLElement,
  was: RowSizes,
  known: RowSizesKnown,
  tallKey: string,
  range: { start: number; end: number }
): { sizes: RowSizes; known: RowSizesKnown } {
  const drawn = drawnRowKinds(tallKey, range.start, range.end)
  const heightOf = (wanted: boolean, selector: string): number =>
    (wanted && container.querySelector(selector)?.getBoundingClientRect().height) || 0
  const rowRead = heightOf(
    drawn.row && !known.row,
    ':scope > [data-bot-item-row]:not([data-bot-item-tall]):not([data-bot-item-expanded])'
  )
  const placedRead = heightOf(
    drawn.placed && !known.placed,
    ':scope > [data-bot-item-row][data-bot-item-tall]:not([data-bot-item-expanded])'
  )
  if (!rowRead && !placedRead) {
    return { sizes: was, known }
  }
  const row = rowRead || was.row
  const placed = placedRead || was.placed
  return {
    sizes: row === was.row && placed === was.placed ? was : { row, placed },
    known: { row: known.row || rowRead > 0, placed: known.placed || placedRead > 0 }
  }
}

/** What each drawn expanded row adds to its line's height, by uid: its panel. */
export function readExpandedExtras(
  container: HTMLElement,
  sizes: RowSizes
): ReadonlyMap<string, number> {
  const extras = new Map<string, number>()
  for (const slot of container.querySelectorAll<HTMLElement>(
    ':scope > [data-bot-item-row][data-bot-item-expanded]'
  )) {
    const base = slot.hasAttribute('data-bot-item-tall') ? sizes.placed : sizes.row
    const extra = Math.max(0, Math.round(slot.getBoundingClientRect().height - base))
    extras.set(slot.dataset.botItemRow!, extra)
  }
  return extras
}

export function sameExtras(
  a: ReadonlyMap<string, number>,
  b: ReadonlyMap<string, number>
): boolean {
  return a.size === b.size && [...a].every(([uid, extra]) => b.get(uid) === extra)
}
