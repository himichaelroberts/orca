import { PanelLeftDashed, PanelRightDashed, Pin } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import {
  edgeAutoHideOn,
  setEdgeAutoHide,
  type EdgeAutoHidePanel
} from '@/components/edge-auto-hide/edge-auto-hide-toggle'
import type { CmdJQuickAction } from './quick-actions'

function railOn(): boolean {
  return useAppStore.getState().settings?.experimentalAppRail === true
}

function toggleAction(
  panel: EdgeAutoHidePanel,
  title: string,
  description: string,
  icon: CmdJQuickAction['icon'],
  words: string[]
): CmdJQuickAction {
  return {
    id: `toggle-${panel}-auto-hide`,
    kind: 'action',
    title,
    description,
    icon,
    verbKeywords: [
      translate('cmdj.edgeAutoHide.verbs.pin', 'pin'),
      translate('cmdj.edgeAutoHide.verbs.unpin', 'unpin'),
      translate('cmdj.edgeAutoHide.verbs.autoHide', 'auto-hide'),
      ...words
    ],
    // The rail and left sidebar auto-hide only with the rail on; the palette hides what would do nothing.
    isAvailable: () =>
      panel === 'right' || railOn()
        ? { available: true }
        : { available: false, reason: 'client-action-unsupported' },
    run: async () => {
      setEdgeAutoHide(panel, !edgeAutoHideOn(panel), 'command_palette')
      return { status: 'ok' }
    }
  }
}

/** Pin and unpin for the rail and both sidebars; no default chord, since the obvious ones are taken. */
export function getEdgeAutoHideQuickActions(): CmdJQuickAction[] {
  return [
    toggleAction(
      'left',
      translate('cmdj.edgeAutoHide.left.title', 'Toggle Left Sidebar Auto-Hide'),
      translate(
        'cmdj.edgeAutoHide.left.description',
        'Pin the workspace list, or let it float in from the left edge.'
      ),
      PanelLeftDashed,
      [translate('cmdj.edgeAutoHide.verbs.leftSidebar', 'left sidebar')]
    ),
    toggleAction(
      'right',
      translate('cmdj.edgeAutoHide.right.title', 'Toggle Right Sidebar Auto-Hide'),
      translate(
        'cmdj.edgeAutoHide.right.description',
        'Pin the right panel, or let it float in from the right edge.'
      ),
      PanelRightDashed,
      [translate('cmdj.edgeAutoHide.verbs.rightSidebar', 'right sidebar')]
    ),
    toggleAction(
      'rail',
      translate('cmdj.edgeAutoHide.rail.title', 'Toggle App Rail Auto-Hide'),
      translate(
        'cmdj.edgeAutoHide.rail.description',
        'Pin the app rail, or let it slide in from the left edge.'
      ),
      Pin,
      [translate('cmdj.edgeAutoHide.verbs.rail', 'rail')]
    )
  ]
}
