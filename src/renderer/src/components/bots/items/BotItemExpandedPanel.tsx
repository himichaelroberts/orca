// What an item row shows once expanded, as an ordered list of sections. Its pull request leads, then its
// worker's workspace; later sections (fields, goals, sub-agents) join this list after them.
import { Fragment } from 'react'
import { ChevronRight } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { BotItemPrSection } from './BotItemPrSection'
import { BotItemWorkspaceSection } from './BotItemWorkspaceSection'

/** `tabbable`: the row is in the Tab order; a long group's other rows keep their controls out of it. */
type BotItemPanelContext = { item: BotItem; now: number; tabbable: boolean }

type BotItemPanelSection = { id: string; render: (context: BotItemPanelContext) => React.ReactNode }

const SECTIONS: readonly BotItemPanelSection[] = [
  {
    id: 'pr',
    render: ({ item, now, tabbable }) => (
      <BotItemPrSection links={item.links} now={now} tabbable={tabbable} />
    )
  },
  {
    id: 'workspace',
    render: ({ item, tabbable }) => <BotItemWorkspaceSection item={item} tabbable={tabbable} />
  }
]

export function BotItemExpandedPanel({
  id,
  item,
  now,
  tabbable
}: {
  id: string
  item: BotItem
  now: number
  tabbable: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div
      id={id}
      role="region"
      aria-label={t('bots.items.row.details', 'Details for {{title}}', { title: item.title })}
      // In line with the title, past the arrow, status and number columns.
      className="flex flex-col gap-1.5 pb-1.5 pl-[calc(3rem+var(--bot-item-number-chars,3)*1ch)] pr-2"
    >
      {SECTIONS.map((section) => (
        <Fragment key={section.id}>{section.render({ item, now, tabbable })}</Fragment>
      ))}
    </div>
  )
}

/** The row's arrow: a disclosure, not a menu, so the row's hover actions never stay pinned by it. */
export function BotItemDisclosure({
  expanded,
  panelId,
  tabbable,
  onToggle
}: {
  expanded: boolean
  panelId: string
  tabbable: boolean
  onToggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = expanded
    ? t('bots.items.row.collapse', 'Hide details')
    : t('bots.items.row.expand', 'Show details')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? panelId : undefined}
          aria-label={label}
          tabIndex={tabbable ? undefined : -1}
          className="-mx-1 flex h-5 w-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          onClick={onToggle}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5 transition-transform motion-reduce:transition-none',
              expanded && 'rotate-90'
            )}
          />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
