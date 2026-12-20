// An expanded item's Workspace section: its worker's worktree, with buttons into the bot's Project tab
// scoped to it. The tab opens in place, never the worktree's terminal, and leads back to this item.
import { useContext, useMemo } from 'react'
import { Files, GitBranch, GitPullRequest, ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { AgentSessionHistoryIcon } from '@/components/right-sidebar/activity-bar/agent-session-history-icon'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import type { BotChatTreeWorker } from '../../../../../shared/bots/bot-chat-tree'
import { botItemWorkspace, botProjectRepoIds } from '../../../../../shared/bots/bot-project-roots'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { useBotChatTree } from '../use-bot-chat-tree'
import { useBotHostLabel } from '../use-bot-host-label'
import { openBotProjectRoot } from '../project/bot-project-open'
import type { BotProjectTab } from '../project/bot-project-tab'
import { useShowItemWorktree } from '../project/bot-worktree-highlight'
import { BotItemBotContext } from './bot-item-bot-context'
import { useOpenWeb } from './BotItemLinks'

export type BotItemWorkspaceView =
  /** `unreachable`: still running on a computer this window holds no worktree for. */
  | {
      kind: 'live' | 'unreachable'
      branch: string
      /** The paired computer it runs on, by name; null on this one. */
      host: string | null
      state: BotChatTreeWorker['state'] | null
    }
  | { kind: 'removed'; branch: string | null; pr: { number: number; url: string } | null }
  /** No worker has a worktree yet: the bot's bound project, or its home when it has none. */
  | { kind: 'none'; project: string | null }

export function BotItemWorkspaceSection({
  item,
  tabbable
}: {
  item: BotItem
  tabbable: boolean
}): React.JSX.Element | null {
  const botOf = useContext(BotItemBotContext)
  return botOf ? <BotItemWorkspace bot={botOf(item)} item={item} tabbable={tabbable} /> : null
}

function BotItemWorkspace({
  bot,
  item,
  tabbable
}: {
  bot: Bot
  item: BotItem
  tabbable: boolean
}): React.JSX.Element {
  // The sidebar's own read of the bot's chats, and only for an item that has had a worker.
  const hasWorker = item.links.some((link) => link.kind === 'dispatch' && !link.neverStarted)
  const { chats } = useBotChatTree(hasWorker ? bot : null)
  const workers = useMemo(
    () => chats.flatMap((chat) => [...chat.running, ...chat.finished]),
    [chats]
  )
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const workspace = useMemo(() => {
    const live = new Set(
      Object.values(worktreesByRepo).flatMap((rows) => (rows ?? []).map((row) => row.id))
    )
    return botItemWorkspace(item.links, workers, (id) => live.has(id))
  }, [item.links, workers, worktreesByRepo])
  const liveId = workspace?.status === 'live' ? workspace.worktreeId : null
  useShowItemWorktree(liveId)
  const storeBranch = useAppStore((s) =>
    liveId ? (findWorktreeById(s, liveId)?.branch ?? null) : null
  )
  const parsedHost = parseExecutionHostId(workspace?.hostId)
  const host = useBotHostLabel(
    parsedHost?.kind === 'runtime' ? parsedHost.id : LOCAL_EXECUTION_HOST_ID
  )
  const projects = useAppStore((s) => s.projects)
  const projectHostSetups = useAppStore((s) => s.projectHostSetups)
  const repos = useAppStore((s) => s.repos)
  const bound = workspace
    ? null
    : (botProjectRepoIds(bot, projects, projectHostSetups)[0]?.repoId ?? null)
  const home = folderWorkspaceKey(bot.folderWorkspaceId)
  const rootKey = liveId ? `worker:${liveId}` : bound ? `project:${bound}` : null
  // The other door: the Project tab showing this worktree lights the section.
  const shown = useAppStore(
    (s) =>
      liveId !== null &&
      s.activeWorktreeId === home &&
      s.botProjectTarget?.homeWorktreeId === home &&
      s.botProjectTarget.rootKey === rootKey
  )
  const worker = workspace
    ? workers.find((entry) => entry.worktreeId === workspace.worktreeId)
    : undefined
  const view: BotItemWorkspaceView = !workspace
    ? {
        kind: 'none',
        project: bound ? (repos.find((repo) => repo.id === bound)?.displayName ?? null) : null
      }
    : workspace.status === 'removed'
      ? { kind: 'removed', branch: workspace.branch, pr: workspace.pr }
      : {
          kind: workspace.status,
          branch: workspace.branch ?? storeBranch ?? workspace.worktreeId,
          host,
          state: worker?.state ?? null
        }
  return (
    <BotItemWorkspaceBody
      view={view}
      shown={shown}
      tabbable={tabbable}
      onOpen={(tab) =>
        openBotProjectRoot(bot, rootKey, tab, { itemUid: item.uid, itemNumber: item.number })
      }
    />
  )
}

export function BotItemWorkspaceBody({
  view,
  shown,
  tabbable,
  onOpen
}: {
  view: BotItemWorkspaceView
  shown: boolean
  tabbable: boolean
  onOpen: (tab: BotProjectTab) => void
}): React.JSX.Element {
  const t = useTranslate()
  const openWeb = useOpenWeb()
  const tabIndex = tabbable ? undefined : -1
  const tabs: {
    tab: BotProjectTab
    label: string
    icon: React.ComponentType<{ size?: number; className?: string }>
  }[] = [
    { tab: 'explorer', label: t('bots.project.subTab.files', 'Files'), icon: Files },
    {
      tab: 'source-control',
      label: t('bots.items.workspace.changes', 'Changes'),
      icon: GitBranch
    },
    { tab: 'checks', label: t('bots.project.subTab.checks', 'Checks'), icon: ListChecks },
    {
      tab: 'vault',
      label: t('bots.project.subTab.agents', 'Agents'),
      icon: AgentSessionHistoryIcon
    }
  ]
  const line =
    view.kind === 'live' || view.kind === 'unreachable'
      ? [
          view.host ? t('bots.chats.onHost', 'on {{host}}', { host: view.host }) : null,
          view.state ? workerStateLabel(view.state, t) : null
        ]
          .filter(Boolean)
          .join(' · ')
      : null
  return (
    <section
      className={cn('-mx-1 flex flex-col gap-1 rounded-md px-1', shown && 'bg-accent')}
      data-bot-item-workspace={view.kind}
    >
      <h4 className="text-xs leading-4 font-medium text-muted-foreground">
        {t('bots.items.workspace.title', 'Workspace')}
      </h4>
      {view.kind === 'none' ? (
        <>
          <span className="text-xs text-muted-foreground">
            {t('bots.items.workspace.none', 'No worker has a worktree for this item yet.')}
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="self-start"
            tabIndex={tabIndex}
            onClick={() => onOpen('explorer')}
          >
            <Files />
            {view.project
              ? t('bots.items.workspace.openProject', 'Open {{name}}', { name: view.project })
              : t('bots.items.workspace.openHome', 'Open the bot’s home')}
          </Button>
        </>
      ) : (
        <>
          <span className="flex min-w-0 items-center gap-1.5 text-xs">
            <GitBranch className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            <span
              className={cn(
                'min-w-0 truncate font-mono',
                view.kind === 'removed' && 'text-muted-foreground'
              )}
            >
              {view.branch ?? t('bots.items.workspace.removedBranch', 'Removed worktree')}
            </span>
          </span>
          {line ? <span className="truncate text-xs text-muted-foreground">{line}</span> : null}
          {view.kind === 'removed' ? (
            <span className="text-xs text-muted-foreground">
              {t(
                'bots.items.workspace.removed',
                'The worktree was removed after the worker finished, so its files and checks can’t be read here.'
              )}
            </span>
          ) : null}
          {view.kind === 'unreachable' ? (
            <span className="text-xs text-muted-foreground">
              {t(
                'bots.items.workspace.unreachable',
                'Its computer hasn’t sent this worktree to this window yet.'
              )}
            </span>
          ) : null}
          <div className="flex flex-wrap gap-1">
            {view.kind === 'live'
              ? tabs.map(({ tab, label, icon: Icon }) => (
                  <Button
                    key={tab}
                    type="button"
                    variant="outline"
                    size="xs"
                    tabIndex={tabIndex}
                    onClick={() => onOpen(tab)}
                  >
                    <Icon size={12} />
                    {label}
                  </Button>
                ))
              : null}
            {view.kind === 'removed' && view.pr ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                tabIndex={tabIndex}
                onClick={(event) => view.pr && openWeb(view.pr.url, event)}
              >
                <GitPullRequest />
                {t('bots.items.workspace.openPr', 'Pull request #{{number}}', {
                  number: view.pr.number
                })}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}

function workerStateLabel(
  state: BotChatTreeWorker['state'],
  t: ReturnType<typeof useTranslate>
): string {
  switch (state) {
    case 'running':
      return t('bots.items.workspace.state.running', 'running')
    case 'needs-you':
      return t('bots.items.workspace.state.needsYou', 'needs you')
    case 'asking-bot':
      return t('bots.items.workspace.state.askingBot', 'asking the bot')
    case 'unreachable':
      return t('bots.items.workspace.state.unreachable', 'can’t reach it')
    case 'done':
      return t('bots.items.workspace.state.done', 'done')
    case 'failed':
      return t('bots.items.workspace.state.failed', 'failed')
  }
}
