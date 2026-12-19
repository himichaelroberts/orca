import '../panel-target/bot-project-target-clearing'
import { useMemo } from 'react'
import type { ActiveRightSidebarTab } from '../../../../../shared/ui-chrome/ui-chrome-types'
import type { ActivityBarItem } from './activity-bar-buttons'
import { arrangeActivityItems } from './activity-bar-arrangement'
import { botProjectPillTab, isBotProjectSubTab } from './right-sidebar-activity-visibility'

/** A bot's Project pill stands for its sub-tabs, which have no pills of their own. */
export function useBotProjectPills({
  availableItems,
  pageOrder,
  effectiveTab,
  isBotPage,
  selectActivityTab
}: {
  availableItems: ActivityBarItem[]
  pageOrder: string[]
  effectiveTab: ActiveRightSidebarTab
  isBotPage: boolean
  selectActivityTab: (tab: ActiveRightSidebarTab, fromKeyboard: boolean) => void
}) {
  const orderedItems = useMemo(
    () =>
      arrangeActivityItems(
        isBotPage ? availableItems.filter((item) => !isBotProjectSubTab(item)) : availableItems,
        pageOrder
      ),
    [availableItems, isBotPage, pageOrder]
  )
  const pillTab = botProjectPillTab(effectiveTab, availableItems, isBotPage)
  const selectPillTab = (tab: ActiveRightSidebarTab, fromKeyboard: boolean): void => {
    // The Project pill again, while a sub-tab shows: stay on that sub-tab.
    if (tab !== pillTab || tab === effectiveTab) {
      selectActivityTab(tab, fromKeyboard)
    }
  }
  return { orderedItems, pillTab, selectPillTab }
}
