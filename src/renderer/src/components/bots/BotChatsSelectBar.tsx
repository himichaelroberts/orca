// The Chats tab's select mode: a box on each row, and a bar to select all and delete the picked chats.
import { useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useDeleteOrcaChats } from '@/lib/agent-session/chat-deletion/orca-chats-bulk-delete'
import type { BotChatBulkSkip } from '../../../../shared/bots/bot-chat-bulk-delete'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'

export type BotChatRowSelection = {
  checked: boolean
  /** Why the row can't be picked; null when it can. */
  blockedReason: string | null
  onToggle: (checked: boolean) => void
}

export function botChatBulkSkipText(t: Translate, reason: BotChatBulkSkip): string {
  if (reason === 'home') {
    return t('bots.chats.select.homeBlocked', 'A Home Chat is deleted from its own menu')
  }
  if (reason === 'running') {
    return t('bots.chats.select.runningBlocked', "A running chat can't be picked")
  }
  if (reason === 'workers') {
    return t('bots.chats.select.workersBlocked', "A chat whose workers still run can't be picked")
  }
  return t('bots.chats.select.menuOnlyBlocked', "This chat can't be deleted in a batch")
}

export function BotChatSelectBox({
  title,
  selection
}: {
  title: string
  selection: BotChatRowSelection
}): React.JSX.Element {
  const t = useTranslate()
  const box = (
    // Positioned, so it sits over the row's own full-size button.
    <span className="relative flex h-5 w-4 shrink-0 items-center justify-center">
      <Checkbox
        size="sm"
        checked={selection.checked}
        disabled={selection.blockedReason !== null}
        aria-label={t('bots.chats.select.one', 'Select {{name}}', { name: title })}
        onCheckedChange={(checked) => selection.onToggle(checked === true)}
      />
    </span>
  )
  if (!selection.blockedReason) {
    return box
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{box}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-72">
        {selection.blockedReason}
      </TooltipContent>
    </Tooltip>
  )
}

/** Mounted only in select mode, so the tab itself needs no confirm dialog. */
export function BotChatsSelectBar({
  hostId,
  chats,
  selected,
  allState,
  selectableCount,
  offline,
  onToggleAll,
  onDone
}: {
  hostId: ExecutionHostId
  /** Every listed chat; the delete reads the latest before each chat, to skip one that started a turn. */
  chats: readonly BotChatTreeChat[]
  selected: ReadonlySet<string>
  allState: boolean | 'indeterminate'
  selectableCount: number
  offline: boolean
  onToggleAll: () => void
  onDone: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const deleteChats = useDeleteOrcaChats()
  const [deleting, setDeleting] = useState(false)
  const latest = useRef(chats)
  useEffect(() => {
    latest.current = chats
  }, [chats])
  const selectedCount = selected.size
  const onDelete = (): void => {
    setDeleting(true)
    void runBulkDelete(() => deleteChats(hostId, [...selected], () => latest.current), {
      onDone,
      settle: () => setDeleting(false)
    })
  }
  return (
    <div className="flex min-w-0 items-center gap-2 px-2 pb-1.5">
      <Checkbox
        size="sm"
        checked={allState}
        disabled={selectableCount === 0 || deleting}
        aria-label={t('bots.chats.select.all', 'Select all')}
        onCheckedChange={onToggleAll}
      />
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {selectedCount > 0
          ? t('bots.chats.select.count', '{{count}} selected', {
              count: selectedCount,
              defaultValue_one: '{{count}} selected'
            })
          : t('bots.chats.select.all', 'Select all')}
      </span>
      <Button
        variant="destructive"
        size="xs"
        disabled={selectedCount === 0 || deleting || offline}
        onClick={onDelete}
      >
        <Trash2 />
        {t('bots.chats.select.delete', 'Delete')}
      </Button>
      <Button variant="ghost" size="xs" disabled={deleting} onClick={onDone}>
        {t('bots.chats.select.done', 'Done')}
      </Button>
    </div>
  )
}

async function runBulkDelete(
  run: () => Promise<unknown>,
  { onDone, settle }: { onDone: () => void; settle: () => void }
): Promise<void> {
  try {
    // Null: cancelled or the host can't delete, so the picks stay.
    if (await run()) {
      onDone()
    }
  } finally {
    settle()
  }
}
