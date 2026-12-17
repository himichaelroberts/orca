import { useCallback, useState } from 'react'
import { useAppStore } from '@/store'

type PopoverItem = { key: string; worktreeId: string | null }

/** The row whose popover is open, scoped to the workspace it was opened in. */
export function useActivityInboxPopover(): {
  popoverItemKey: string | null
  setPopoverItem: (item: null) => void
  handlePopoverOpenChange: (key: string, open: boolean) => void
  closePopover: () => void
} {
  const [popoverItem, setPopoverItem] = useState<PopoverItem | null>(null)
  const activeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  // Clear popover state when navigating to a different workspace so switching back never reopens a stale popover.
  if (popoverItem && popoverItem.worktreeId !== activeWorktreeId) {
    setPopoverItem(null)
  }
  const handlePopoverOpenChange = useCallback((key: string, open: boolean) => {
    setPopoverItem((current) =>
      open
        ? { key, worktreeId: useAppStore.getState().activeWorktreeId }
        : current?.key === key
          ? null
          : current
    )
  }, [])
  const closePopover = useCallback(() => setPopoverItem(null), [])
  return {
    popoverItemKey:
      popoverItem && popoverItem.worktreeId === activeWorktreeId ? popoverItem.key : null,
    setPopoverItem,
    handlePopoverOpenChange,
    closePopover
  }
}
