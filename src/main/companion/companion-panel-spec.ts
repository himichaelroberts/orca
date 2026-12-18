// Floating companion panels (proposals/orca-companion): the pet and the voice bar share one host.

export const COMPANION_SPIKE_ENV = 'ORCA_COMPANION_SPIKE'

export const COMPANION_PANEL_LEVELS = ['floating', 'status', 'screen-saver'] as const
export type CompanionPanelLevel = (typeof COMPANION_PANEL_LEVELS)[number]

export type CompanionPanelRole = 'pet' | 'voiceBar'

export type CompanionPanelSpec = {
  size: { width: number; height: number }
  /** The pet never takes keys; the voice bar does while open (Talk to Home). */
  takesKeyboard: boolean
  level: CompanionPanelLevel
  anchor: 'bottomRight' | 'bottomCentre'
}

export const COMPANION_PANEL_SPECS: Record<CompanionPanelRole, CompanionPanelSpec> = {
  pet: {
    size: { width: 200, height: 200 },
    takesKeyboard: false,
    level: 'floating',
    anchor: 'bottomRight'
  },
  voiceBar: {
    size: { width: 480, height: 140 },
    takesKeyboard: true,
    level: 'status',
    anchor: 'bottomCentre'
  }
}

const EDGE_MARGIN = 24

type Rect = { x: number; y: number; width: number; height: number }

/** Off unless the developer launches with ORCA_COMPANION_SPIKE=1. */
export function isCompanionSpikeEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
  return env[COMPANION_SPIKE_ENV] === '1'
}

/** Anchored in the work area and clamped so a panel never sits off its display. */
export function companionPanelBounds(workArea: Rect, spec: CompanionPanelSpec): Rect {
  const width = Math.min(spec.size.width, workArea.width)
  const height = Math.min(spec.size.height, workArea.height)
  const x =
    spec.anchor === 'bottomCentre'
      ? workArea.x + Math.round((workArea.width - width) / 2)
      : Math.max(workArea.x, workArea.x + workArea.width - width - EDGE_MARGIN)
  const y = Math.max(workArea.y, workArea.y + workArea.height - height - EDGE_MARGIN)
  return { x, y, width, height }
}

/** The display after the current one, wrapping; the first when the current one is gone. */
export function nextCompanionDisplayId(
  displayIds: readonly number[],
  currentId: number | null
): number | null {
  if (displayIds.length === 0) {
    return null
  }
  const index = currentId === null ? -1 : displayIds.indexOf(currentId)
  return displayIds[(index + 1) % displayIds.length]
}
