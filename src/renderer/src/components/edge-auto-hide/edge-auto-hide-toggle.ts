import { useAppStore } from '@/store/index'
import {
  trackAppRailAutoHideToggled,
  trackSidebarAutoHideToggled
} from '@/components/app-rail/app-rail-telemetry'

export type EdgeAutoHidePanel = 'rail' | 'left' | 'right'
export type EdgeAutoHideToggleSource = 'pin_handle' | 'settings' | 'command_palette'

const SETTING = {
  rail: 'appRailAutoHide',
  left: 'leftSidebarAutoHide',
  right: 'rightSidebarAutoHide'
} as const

export function edgeAutoHideOn(panel: EdgeAutoHidePanel): boolean {
  return useAppStore.getState().settings?.[SETTING[panel]] === true
}

/** Every pin and unpin (the edge pills, settings rows, the palette) goes through here, so each is counted once. */
export function setEdgeAutoHide(
  panel: EdgeAutoHidePanel,
  autoHide: boolean,
  source: EdgeAutoHideToggleSource
): void {
  if (panel === 'rail') {
    trackAppRailAutoHideToggled(autoHide, source === 'pin_handle' ? 'hide_handle' : source)
  } else {
    trackSidebarAutoHideToggled(panel, autoHide, source)
  }
  void useAppStore.getState().updateSettings({ [SETTING[panel]]: autoHide })
}

/** Under reduced motion panels appear without sliding, so nothing waits on a slide. */
export function edgeSlideMs(slideMs: number): number {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : slideMs
}
