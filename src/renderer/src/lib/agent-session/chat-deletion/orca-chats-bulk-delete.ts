// Delete the chats picked in a bot's Chats tab: one confirm naming the count, then each chat through
// the same host delete the row menu uses, skipping any that became a Home or started a turn since.
import { useCallback } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { BotChatTreeChat } from '../../../../../shared/bots/bot-chat-tree'
import {
  deleteBotChatsInTurn,
  type BotChatBulkDeleteReport
} from '../../../../../shared/bots/bot-chat-bulk-delete'
import { prepareOrcaChatDelete } from './orca-chat-delete'
import { orcaChatDeleteRefusalText } from '../../../../../shared/agent-session/chat-deletion/orca-chat-delete'

/** Why some chats stayed: changed since the pick (kept, never stopped), then the host's own refusal. */
function bulkDeleteMissedText(report: BotChatBulkDeleteReport): string {
  const refusal = report.refused[0]?.reason
  return [
    report.skipped.length > 0
      ? translate(
          'chats.bulkDelete.skippedWhy',
          'Kept chats that started running or changed since you picked them.'
        )
      : null,
    refusal === undefined
      ? null
      : refusal === 'failed'
        ? translate('chats.delete.failed', "Couldn't delete the chat")
        : orcaChatDeleteRefusalText(translate, refusal)
  ]
    .filter(Boolean)
    .join(' ')
}

/** Null when nothing ran: the owner cancelled, or the host can't delete chats. */
export function useDeleteOrcaChats(): (
  hostId: ExecutionHostId,
  chatIds: readonly string[],
  currentChats: () => readonly BotChatTreeChat[]
) => Promise<BotChatBulkDeleteReport | null> {
  const confirm = useConfirmationDialog()
  return useCallback(
    async (hostId, chatIds, currentChats) => {
      if (chatIds.length === 0) {
        return null
      }
      const prepared = await prepareOrcaChatDelete({ hostId })
      if (!prepared) {
        return null
      }
      const count = chatIds.length
      // Always asked: the row menu's "don't ask again" covers one chat, not a batch.
      const confirmed = await confirm({
        title: translate('chats.bulkDelete.title', 'Delete {{count}} chats?', {
          count,
          defaultValue_one: 'Delete {{count}} chat?'
        }),
        description: prepared.hostLabel
          ? translate(
              'chats.bulkDelete.descriptionHost',
              "Permanently removes {{count}} chats from {{host}}. This can't be undone. Their agents' own transcripts, memory, items and workers stay.",
              {
                count,
                host: prepared.hostLabel,
                defaultValue_one:
                  "Permanently removes {{count}} chat from {{host}}. This can't be undone. Its agent's own transcript, memory, items and workers stay."
              }
            )
          : translate(
              'chats.bulkDelete.description',
              "Permanently removes {{count}} chats. This can't be undone. Their agents' own transcripts, memory, items and workers stay.",
              {
                count,
                defaultValue_one:
                  "Permanently removes {{count}} chat. This can't be undone. Its agent's own transcript, memory, items and workers stay."
              }
            ),
        confirmLabel: translate('chats.bulkDelete.action', 'Delete {{count}}', { count }),
        confirmVariant: 'destructive'
      })
      if (!confirmed) {
        return null
      }
      const report = await deleteBotChatsInTurn(chatIds, currentChats, async (chatId) =>
        prepared.run(chatId)
      )
      const missed = report.skipped.length + report.refused.length
      if (missed === 0) {
        toast.success(
          translate('chats.bulkDelete.done', 'Deleted {{count}} chats', {
            count: report.deleted.length,
            defaultValue_one: 'Deleted {{count}} chat'
          })
        )
      } else {
        toast.error(
          translate('chats.bulkDelete.partial', 'Deleted {{deleted}} of {{count}} chats', {
            deleted: report.deleted.length,
            count,
            defaultValue_one: 'Deleted {{deleted}} of {{count}} chat'
          }),
          { description: bulkDeleteMissedText(report) }
        )
      }
      return report
    },
    [confirm]
  )
}
