import type { ActiveRightSidebarTab } from '../../../../../shared/ui-chrome/ui-chrome-types'

/** The right-sidebar tabs a bot page shows inside its Project tab. */
export type BotProjectTab = 'explorer' | 'source-control' | 'checks' | 'vault'

export function isBotProjectTab(tab: ActiveRightSidebarTab): tab is BotProjectTab {
  return tab === 'explorer' || tab === 'source-control' || tab === 'checks' || tab === 'vault'
}
