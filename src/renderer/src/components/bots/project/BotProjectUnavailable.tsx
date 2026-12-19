import { CircleSlash } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

/** Why the chosen root can't be read right now, in place of its panel. */
export function BotProjectUnavailable({ reason }: { reason: string }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      role="status"
      className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center"
    >
      <CircleSlash className="size-5 text-muted-foreground" aria-hidden />
      <div className="text-sm font-medium text-foreground">
        {t('bots.project.unavailable.title', 'Unavailable')}
      </div>
      <div className="text-xs text-muted-foreground">{reason}</div>
    </div>
  )
}
