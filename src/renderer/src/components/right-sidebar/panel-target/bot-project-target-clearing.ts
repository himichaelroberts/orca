import { useAppStore } from '@/store/index'

// Leaving a bot's page forgets the root its Project tab showed, so returning shows its home.
useAppStore.subscribe((state, previous) => {
  if (
    state.activeWorktreeId !== previous.activeWorktreeId &&
    state.botProjectTarget &&
    state.botProjectTarget.homeWorktreeId !== state.activeWorktreeId
  ) {
    state.setBotProjectTarget(null)
  }
})
