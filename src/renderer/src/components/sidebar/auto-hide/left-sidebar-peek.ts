import { useAppStore } from '@/store/index'
import { selectLeftSidebarAutoHide } from '@/components/app-rail/app-rail-layout'

/** Shows the workspace list: floats an auto-hidden list in and focuses it, else opens the docked one. */
export function showWorkspaceList(): void {
  const state = useAppStore.getState()
  if (selectLeftSidebarAutoHide(state)) {
    state.requestLeftSidebarPeek('show')
    return
  }
  state.setSidebarOpen(true)
}

/** A workspace, bot or chat picked in a floating list puts the list away, so the pick shows unobstructed. */
export function tuckWorkspaceListAfterPick(): void {
  const state = useAppStore.getState()
  if (state.leftSidebarPeeking && selectLeftSidebarAutoHide(state)) {
    state.requestLeftSidebarPeek('tuck')
  }
}
