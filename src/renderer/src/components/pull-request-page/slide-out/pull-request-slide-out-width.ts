export const SLIDE_OUT_MIN_WIDTH = 420
/** The chat keeps at least this much on the left, so a click outside can always close the panel. */
export const SLIDE_OUT_MIN_UNCOVERED = 120

export function defaultSlideOutWidth(windowWidth: number): number {
  return Math.round(windowWidth * 0.5)
}

export function clampSlideOutWidth(width: number, windowWidth: number): number {
  const max = Math.max(SLIDE_OUT_MIN_WIDTH, windowWidth - SLIDE_OUT_MIN_UNCOVERED)
  return Math.round(Math.min(max, Math.max(SLIDE_OUT_MIN_WIDTH, width)))
}
