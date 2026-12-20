import { House } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { findBotByWorkspace } from '@/components/bots/bot-workspace'
import { useTranslate } from '@/i18n/use-translate'
import { useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { openBotHomeTab } from '@/lib/bot-home-open'
import { useAppStore } from '@/store'
import { botChatReference } from '../../../../../../shared/bots/bot-chat-references'
import { parseWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'
import { CopyOrcaIdMenuItem } from './NativeChatCopyOrcaSessionIdMenuItem'

/** A bot's chat: copy a link to it that opens it from any chat, and go back to the bot's Home Chat. */
export function NativeChatBotChatLinkMenuItems({
  pane,
  resolveOrcaSessionId
}: {
  pane: { tabId: string; worktreeId: string; sessionId: string }
  resolveOrcaSessionId: () => Promise<string | null>
}): React.JSX.Element | null {
  const t = useTranslate()
  const hostId = useAppStore((state) => state.activeWorkspaceExecutionHostId ?? undefined)
  const title = useAppStore((state) => {
    const tab = state.unifiedTabsByWorktree[pane.worktreeId]?.find(({ id }) => id === pane.tabId)
    return tab?.customLabel ?? tab?.label ?? ''
  })
  const homes = useBotsEnabled() && parseWorkspaceKey(pane.worktreeId)?.type === 'folder'
  const bot = findBotByWorkspace(useBots(homes), pane.worktreeId, hostId)
  if (!bot) {
    return null
  }
  const resolveLink = async (): Promise<string | null> => {
    const id = await resolveOrcaSessionId()
    return id ? botChatReference(title, id, bot.id) : null
  }
  return (
    <>
      <CopyOrcaIdMenuItem
        resolveOrcaSessionId={resolveLink}
        copy={{
          label: t('components.native-chat.contextMenu.copyChatLink', 'Copy Link'),
          tooltip: t(
            'components.native-chat.contextMenu.chatLinkTooltip',
            'A link to this chat. Paste it in another chat in Orca to open this one from there; it keeps working after a rename.'
          ),
          copied: t('components.native-chat.contextMenu.chatLinkCopied', 'Chat link copied'),
          failed: t('components.native-chat.contextMenu.chatLinkCopyFailed', 'Unable to copy link')
        }}
      />
      {pane.sessionId !== bot.chatSessionId ? (
        <DropdownMenuItem onSelect={() => void openBotHomeTab(bot)}>
          <House />
          {t('components.native-chat.contextMenu.backToHomeChat', 'Back to Home Chat')}
        </DropdownMenuItem>
      ) : null}
    </>
  )
}
