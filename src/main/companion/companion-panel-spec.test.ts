import { describe, expect, it } from 'vitest'
import {
  COMPANION_PANEL_SPECS,
  companionPanelBounds,
  isCompanionSpikeEnabled,
  nextCompanionDisplayId
} from './companion-panel-spec'

describe('companion panel spec', () => {
  it('is off unless the flag is exactly 1', () => {
    expect(isCompanionSpikeEnabled({})).toBe(false)
    expect(isCompanionSpikeEnabled({ ORCA_COMPANION_SPIKE: 'true' })).toBe(false)
    expect(isCompanionSpikeEnabled({ ORCA_COMPANION_SPIKE: '1' })).toBe(true)
  })

  it('anchors panels inside an offset display and clamps to undersized ones', () => {
    const left = { x: -1920, y: 25, width: 1920, height: 1055 }
    expect(companionPanelBounds(left, COMPANION_PANEL_SPECS.pet)).toEqual({
      x: -184,
      y: 876,
      width: 160,
      height: 180
    })
    expect(companionPanelBounds(left, COMPANION_PANEL_SPECS.voiceBar)).toEqual({
      x: -1200,
      y: 916,
      width: 480,
      height: 140
    })
    expect(
      companionPanelBounds({ x: 100, y: 50, width: 120, height: 100 }, COMPANION_PANEL_SPECS.pet)
    ).toEqual({ x: 100, y: 50, width: 120, height: 100 })
  })

  it('cycles displays and recovers when the current one was removed', () => {
    expect(nextCompanionDisplayId([1, 2, 3], 3)).toBe(1)
    expect(nextCompanionDisplayId([1, 2, 3], 1)).toBe(2)
    expect(nextCompanionDisplayId([1, 2], 9)).toBe(1)
    expect(nextCompanionDisplayId([], 1)).toBeNull()
  })
})
