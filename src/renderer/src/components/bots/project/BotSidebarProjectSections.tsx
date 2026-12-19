import { useMemo, useState } from 'react'
import { Files, Folder, FolderGit2, GitBranch, ListChecks } from 'lucide-react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { AgentSessionHistoryIcon } from '@/components/right-sidebar/activity-bar/agent-session-history-icon'
import type { Bot } from '../../../../../shared/bot-types'
import {
  botRemovedWorkerRows,
  type BotProjectRoot,
  type BotRemovedWorkerRow
} from '../../../../../shared/bots/bot-project-roots'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { useBotItems } from '../items/use-bot-items'
import { useOpenWeb } from '../items/BotItemLinks'
import { useBotProjectRoots } from './use-bot-project-roots'
import { openBotProjectRoot } from './bot-project-open'
import type { BotProjectTab } from './bot-project-tab'
import { useItemShowsWorktree } from './bot-worktree-highlight'

/** Past this many live worktrees the rest fold behind "Show N more". */
const VISIBLE_WORKTREES = 8

/** Under an unfolded bot, after its chats: its projects' main checkouts, then its worktrees, live and
 *  recently removed. A row shows its root in the Project tab and never opens a terminal. */
export function BotSidebarProjectSections({
  bot,
  onOpen
}: {
  bot: Bot
  onOpen: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const home = folderWorkspaceKey(bot.folderWorkspaceId)
  const roots = useBotProjectRoots(bot, home)
  const shownKey = useAppStore((s) =>
    s.activeWorktreeId === home && s.botProjectTarget?.homeWorktreeId === home
      ? s.botProjectTarget.rootKey
      : null
  )
  const { read } = useBotItems(bot)
  const projects = roots.filter((root) => root.kind === 'project')
  const workers = roots.filter((root) => root.kind === 'worker')
  const removed = useMemo(
    () =>
      read
        ? botRemovedWorkerRows(read.items, new Set(workers.map((root) => root.worktreeId ?? '')))
        : [],
    [read, workers]
  )
  const [showAll, setShowAll] = useState(false)
  if (projects.length === 0 && workers.length === 0 && removed.length === 0) {
    return null
  }
  const shownWorkers = showAll ? workers : workers.slice(0, VISIBLE_WORKTREES)
  const hiddenCount = workers.length - shownWorkers.length
  const open = (root: BotProjectRoot, tab: BotProjectTab | null): void => {
    onOpen()
    openBotProjectRoot(bot, root.key, tab)
  }
  return (
    <div className="flex flex-col" data-bot-sidebar-project-sections="">
      {projects.length > 0 ? (
        <>
          <SectionHeading label={t('bots.sidebar.projects', 'Projects')} />
          {projects.map((root) => (
            <RootRow key={root.key} root={root} shown={shownKey === root.key} onOpen={open} />
          ))}
        </>
      ) : null}
      {workers.length + removed.length > 0 ? (
        <>
          <SectionHeading
            label={t('bots.sidebar.worktrees', 'Worktrees')}
            count={t('bots.sidebar.worktreesLive', '{{count}} live', { count: workers.length })}
          />
          {shownWorkers.map((root) => (
            <RootRow key={root.key} root={root} shown={shownKey === root.key} onOpen={open} />
          ))}
          {hiddenCount > 0 || showAll ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="ml-1 self-start"
              onClick={() => setShowAll(!showAll)}
            >
              <span className="text-muted-foreground">
                {showAll
                  ? t('bots.workspaces.showFewer', 'Show fewer')
                  : t('bots.workspaces.showMore', 'Show {{count}} more', { count: hiddenCount })}
              </span>
            </Button>
          ) : null}
          {removed.map((row) => (
            <RemovedRow key={row.key} row={row} />
          ))}
        </>
      ) : null}
    </div>
  )
}

export function SectionHeading({
  label,
  count
}: {
  label: string
  count?: string
}): React.JSX.Element {
  return (
    <div className="flex items-center justify-between pt-1.5 pb-0.5 pl-1 pr-2 text-2xs text-muted-foreground">
      <span className="truncate">{label}</span>
      {count ? <span className="shrink-0">{count}</span> : null}
    </div>
  )
}

export function RootRow({
  root,
  shown,
  onOpen
}: {
  root: BotProjectRoot
  shown: boolean
  onOpen: (root: BotProjectRoot, tab: BotProjectTab | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  // An expanded item showing this worker lights its row too.
  const itemShows = useItemShowsWorktree(root.kind === 'worker' ? root.worktreeId : null)
  const Icon = root.kind === 'worker' ? GitBranch : root.hasGit ? FolderGit2 : Folder
  const tabs: {
    tab: BotProjectTab
    label: string
    icon: React.ComponentType<{ size?: number; className?: string }>
  }[] = [
    { tab: 'explorer', label: t('bots.project.subTab.files', 'Files'), icon: Files },
    ...(root.hasGit
      ? [
          {
            tab: 'source-control' as const,
            label: t('bots.project.subTab.sourceControl', 'Source control'),
            icon: GitBranch
          },
          {
            tab: 'checks' as const,
            label: t('bots.project.subTab.checks', 'Checks'),
            icon: ListChecks
          }
        ]
      : []),
    {
      tab: 'vault',
      label: t('bots.project.subTab.agents', 'Agents'),
      icon: AgentSessionHistoryIcon
    }
  ]
  const trailing =
    root.kind === 'project'
      ? root.worktreeId
        ? root.hasGit
          ? t('bots.sidebar.mainCheckout', 'main')
          : t('bots.sidebar.folder', 'folder')
        : t('bots.sidebar.notHere', 'not here')
      : null
  return (
    <div
      className={cn(
        'group/root relative flex h-6 min-w-0 items-center rounded-md pr-1 hover:bg-sidebar-accent',
        (shown || itemShows) && 'bg-sidebar-accent'
      )}
    >
      <button
        type="button"
        className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md pl-1 text-left text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        aria-current={shown ? 'true' : undefined}
        onClick={() => onOpen(root, null)}
      >
        <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{root.name}</span>
        {trailing ? (
          <span className="shrink-0 text-2xs text-muted-foreground group-hover/root:hidden group-focus-within/root:hidden">
            {trailing}
          </span>
        ) : null}
      </button>
      {/* The four tabs, on hover or focus; each shows this root on that tab. */}
      <div className="hidden shrink-0 items-center group-hover/root:flex group-focus-within/root:flex">
        {tabs.map(({ tab, label, icon: TabIcon }) => (
          <Tooltip key={tab}>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('bots.sidebar.openRootTab', '{{tab}}: {{name}}', {
                  tab: label,
                  name: root.name
                })}
                onClick={() => onOpen(root, tab)}
              >
                <TabIcon size={12} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">{label}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  )
}

export function RemovedRow({ row }: { row: BotRemovedWorkerRow }): React.JSX.Element {
  const t = useTranslate()
  const openWeb = useOpenWeb()
  return (
    <button
      type="button"
      className="flex h-6 min-w-0 items-center gap-1.5 rounded-md pl-1 pr-2 text-left text-xs text-muted-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
      title={row.pr.title ?? undefined}
      onClick={(event) => openWeb(row.pr.url, event)}
    >
      <GitBranch className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {row.pr.title ??
          t('bots.sidebar.removedItem', 'Item #{{number}}', { number: row.itemNumber })}
      </span>
      <span className="shrink-0 text-2xs">
        {t('bots.sidebar.removedPr', 'removed · #{{number}}', { number: row.pr.number })}
      </span>
    </button>
  )
}
