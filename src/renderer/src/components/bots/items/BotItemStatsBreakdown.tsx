// An item's Stats breakdown: agent time by chat (workers under the chat that started them), the
// owner's estimated time, and time by theme.
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { formatBotItemDuration as dur } from '../../../../../shared/bots/bot-item-eta'
import {
  BOT_ITEM_THEMES,
  type BotItemChatTime,
  type BotItemTheme,
  type BotItemTimeBreakdown
} from '../../../../../shared/bots/bot-item-time-breakdown'

/** Agent time by chat, the owner's estimated time, and time by theme. */
export function BotItemStatsBreakdown({
  breakdown
}: {
  breakdown: BotItemTimeBreakdown
}): React.JSX.Element {
  const t = useTranslate()
  const themes = BOT_ITEM_THEMES.flatMap((theme) => {
    const ms = breakdown.themes[theme]
    return ms ? [{ theme, ms }] : []
  })
  return (
    <>
      {breakdown.chats.length > 0 ? (
        <table className="mt-2.5 w-full table-fixed border-collapse text-xs">
          <colgroup>
            <col />
            <col className="w-14" />
          </colgroup>
          <thead>
            <tr className="text-[11px] text-muted-foreground">
              <th className="pb-1 text-left font-normal">
                {t('bots.items.stats.byChat', 'By chat')}
              </th>
              <th className="pb-1 text-right font-normal">{t('bots.items.stats.time', 'Time')}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {breakdown.chats.map((chat) => (
              <tr key={chat.chatId ?? ''} className="border-t border-border/80">
                <td className="py-1">
                  <span className="block truncate">
                    {botItemChatTimeLabel(chat, t)}
                    {chat.workers > 0 ? (
                      <span className="ml-1 text-muted-foreground">
                        {t('bots.items.stats.chatWorkers', '+ {{count}} workers', {
                          count: chat.workers,
                          defaultValue_one: '+ {{count}} worker'
                        })}
                      </span>
                    ) : null}
                  </span>
                </td>
                <td className="py-1 text-right">
                  {dur(chat.ms)}
                  {chat.running ? '+' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        {breakdown.owner && breakdown.owner.actions > 0 ? (
          <>
            <dt
              className="text-muted-foreground"
              title={t(
                'bots.items.stats.yourTimeHint',
                'Estimated from your answers, comments and status changes on this item: writes under 5 minutes apart are one stretch, with a minute on each side. Reading time is not measured.'
              )}
            >
              {t('bots.items.stats.yourTime', 'Your time')}
            </dt>
            <dd className="tabular-nums">
              ≈ {dur(breakdown.owner.ms)}
              <span className="ml-1 text-muted-foreground">
                {t('bots.items.stats.ownerActions', '{{count}} actions', {
                  count: breakdown.owner.actions,
                  defaultValue_one: '{{count}} action'
                })}
              </span>
            </dd>
          </>
        ) : null}
        {themes.length > 0 ? (
          <>
            <dt
              className="text-muted-foreground"
              title={t(
                'bots.items.stats.themesHint',
                'By rule: Waiting or a 🕒 title is waiting; Planned is planning; a worker or bot turn running is implementing; a linked PR open with nothing running is reviewing; before the first worker is planning; the rest is implementing.'
              )}
            >
              {t('bots.items.stats.themes', 'Themes')}
            </dt>
            <dd className="flex flex-wrap gap-x-3 gap-y-0.5">
              {themes.map(({ theme, ms }) => (
                <span key={theme} className="whitespace-nowrap">
                  {botItemThemeName(theme, t)}{' '}
                  <span className="font-medium tabular-nums">{dur(ms)}</span>
                </span>
              ))}
            </dd>
          </>
        ) : null}
      </dl>
    </>
  )
}

function botItemChatTimeLabel(chat: BotItemChatTime, t: Translate): string {
  if (chat.chatId === null) {
    return t('bots.items.stats.chatUnknown', 'Workers from an unknown chat')
  }
  const name = chat.home
    ? t('bots.items.stats.homeChat', 'Home Chat')
    : (chat.title ?? t('bots.items.stats.chat', 'Chat'))
  return chat.gone
    ? chat.title || chat.home
      ? t('bots.items.stats.deletedNamed', '{{name}} (deleted)', { name })
      : t('bots.items.stats.deletedChat', 'Deleted chat')
    : name
}

function botItemThemeName(theme: BotItemTheme, t: Translate): string {
  switch (theme) {
    case 'planning':
      return t('bots.items.stats.theme.planning', 'Planning')
    case 'implementing':
      return t('bots.items.stats.theme.implementing', 'Implementing')
    case 'reviewing':
      return t('bots.items.stats.theme.reviewing', 'Reviewing')
    case 'waiting':
      return t('bots.items.stats.theme.waiting', 'Waiting')
  }
}
