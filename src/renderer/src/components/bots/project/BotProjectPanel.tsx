import { Suspense, useMemo } from 'react'
import { ArrowLeft, Files, GitBranch, ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { cn } from '@/lib/class-names'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotProjectRoot } from '../../../../../shared/bots/bot-project-roots'
import type { BotProjectTab } from './bot-project-tab'
import {
  PanelTargetProvider,
  type PanelTarget
} from '@/components/right-sidebar/panel-target/panel-target'
import { AgentSessionHistoryIcon } from '@/components/right-sidebar/activity-bar/agent-session-history-icon'
import { useBotForWorkspace } from '../bot-workspace'
import { revealExpandedBotItem } from '../items/use-bot-items-expanded'
import { useBotProjectRoots } from './use-bot-project-roots'
import { BotProjectRootPicker } from './BotProjectRootPicker'
import { BotProjectUnavailable } from './BotProjectUnavailable'
import { BotProjectSourceControl } from './BotProjectSourceControl'

const FileExplorer = lazy(
  () => import('@/components/right-sidebar/file-explorer/panel/FileExplorer')
)
const ChecksPanel = lazy(() => import('@/components/right-sidebar/checks-panel/ChecksPanel'))
const AiVaultPanel = lazy(() => import('@/components/right-sidebar/ai-vault/panel/AiVaultPanel'))
const AiVaultSidebarPanel = lazy(
  () => import('@/components/right-sidebar/ai-vault/panel/AiVaultSidebarPanel')
)

type BotProjectPanelProps = {
  tab: BotProjectTab
  focusVaultSearch: boolean
  onVaultSearchFocusHandled: () => void
}

/** A bot page's Project tab: a root picker over Home, its projects and workers, and four sub-tabs. */
export default function BotProjectPanel(props: BotProjectPanelProps): React.JSX.Element | null {
  const homeWorktreeId = useAppStore((s) => s.activeWorktreeId)
  const bot = useBotForWorkspace(homeWorktreeId)
  if (!bot || !homeWorktreeId) {
    return null
  }
  return <BotProject key={bot.id} bot={bot} homeWorktreeId={homeWorktreeId} {...props} />
}

function BotProject({
  bot,
  homeWorktreeId,
  tab,
  focusVaultSearch,
  onVaultSearchFocusHandled
}: BotProjectPanelProps & { bot: Bot; homeWorktreeId: string }): React.JSX.Element {
  const t = useTranslate()
  // Kept for this home only, so leaving the bot's page shows its home again.
  const pinned = useAppStore((s) =>
    s.botProjectTarget?.homeWorktreeId === homeWorktreeId ? s.botProjectTarget : null
  )
  const roots = useBotProjectRoots(bot, homeWorktreeId, pinned?.rootKey ?? null)
  const setTarget = useAppStore((s) => s.setBotProjectTarget)
  const setRightSidebarTab = useAppStore((s) => s.setRightSidebarTab)
  const selected = pinned ? (roots.find((root) => root.key === pinned.rootKey) ?? null) : roots[0]!
  const worktree = useWorktreeById(
    selected?.kind === 'home' ? null : (selected?.worktreeId ?? null),
    selected?.executionHostId
  )
  // Every sub-tab reads through the root's host: the bot's server, or a repo's SSH connection.
  const repoDisconnected = useAppStore((s) => {
    const connectionId = selected?.repoId
      ? s.repos.find((repo) => repo.id === selected.repoId)?.connectionId
      : null
    return Boolean(connectionId) && s.sshConnectionStates.get(connectionId!)?.status !== 'connected'
  })
  const offline = useBotHostOffline(bot.hostId) || repoDisconnected
  const target = useMemo<PanelTarget | null>(
    () =>
      selected && selected.kind !== 'home' && selected.worktreeId
        ? {
            worktreeId: selected.worktreeId,
            executionHostId: selected.executionHostId,
            placementWorkspaceId: homeWorktreeId
          }
        : null,
    [homeWorktreeId, selected]
  )
  const unavailable = unavailableReason(selected, worktree !== null, offline, t)
  const hasGit = selected?.hasGit ?? false
  const tabs = [
    { id: 'explorer' as const, icon: Files, label: t('bots.project.subTab.files', 'Files') },
    ...(hasGit
      ? [
          {
            id: 'source-control' as const,
            icon: GitBranch,
            label: t('bots.project.subTab.sourceControl', 'Source control')
          },
          {
            id: 'checks' as const,
            icon: ListChecks,
            label: t('bots.project.subTab.checks', 'Checks')
          }
        ]
      : []),
    {
      id: 'vault' as const,
      icon: AgentSessionHistoryIcon,
      label: t('bots.project.subTab.agents', 'Agents')
    }
  ]
  // A root with no Git shows Files in place of its Git tabs.
  const shown = tabs.some((entry) => entry.id === tab) ? tab : 'explorer'
  const origin = pinned?.origin
  const select = (root: BotProjectRoot): void =>
    setTarget(root.kind === 'home' ? null : { homeWorktreeId, rootKey: root.key })
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-1.5 border-b border-border px-2 pt-2">
        {origin ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="self-start"
            onClick={() => returnToItem(bot, origin)}
          >
            <ArrowLeft />
            {t('bots.project.backToItem', 'Item #{{number}}', { number: origin.itemNumber })}
          </Button>
        ) : null}
        <BotProjectRootPicker
          roots={roots}
          selected={selected}
          selectedLabel={selected?.name ?? t('bots.project.root.removed', 'Removed worktree')}
          onSelect={select}
        />
        <div role="tablist" className="flex min-w-0 items-center gap-0.5 pb-1.5">
          {tabs.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={shown === id}
              onClick={() => setRightSidebarTab(id)}
              className={cn(
                'flex h-6 min-w-0 items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground',
                shown === id && 'bg-accent text-foreground'
              )}
            >
              <Icon size={13} className="shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>
      </div>
      {unavailable ? (
        <BotProjectUnavailable reason={unavailable} />
      ) : (
        <PanelTargetProvider value={target}>
          <Suspense fallback={null}>
            <BotProjectBody
              key={selected!.key}
              tab={shown}
              target={target}
              focusVaultSearch={focusVaultSearch}
              onVaultSearchFocusHandled={onVaultSearchFocusHandled}
            />
          </Suspense>
        </PanelTargetProvider>
      )}
    </div>
  )
}

/** Back to the bot's Items tab with the item expanded where it was. */
function returnToItem(bot: Bot, origin: { itemUid: string; itemNumber: number }): void {
  revealExpandedBotItem(bot.id, { uid: origin.itemUid, number: origin.itemNumber })
  const state = useAppStore.getState()
  state.setRightSidebarTab('bot-activity')
  state.setRightSidebarOpen(true)
}

function unavailableReason(
  root: BotProjectRoot | null,
  worktreeKnown: boolean,
  offline: boolean,
  t: ReturnType<typeof useTranslate>
): string | null {
  if (!root) {
    return t('bots.project.unavailable.removed', 'This worktree was removed.')
  }
  if (root.kind === 'home') {
    return null
  }
  if (offline) {
    return t('bots.project.unavailable.offline', 'The computer {{name}} is on is offline.', {
      name: root.name
    })
  }
  if (!root.worktreeId) {
    return t(
      'bots.project.unavailable.noCheckout',
      '{{name}} isn’t checked out on this bot’s computer.',
      {
        name: root.name
      }
    )
  }
  return worktreeKnown ? null : t('bots.project.unavailable.removed', 'This worktree was removed.')
}

function BotProjectBody({
  tab,
  target,
  focusVaultSearch,
  onVaultSearchFocusHandled
}: {
  tab: BotProjectTab
  target: PanelTarget | null
  focusVaultSearch: boolean
  onVaultSearchFocusHandled: () => void
}): React.JSX.Element | null {
  const vaultWorkspace = useMemo(
    () =>
      target
        ? { worktreeId: target.worktreeId, executionHostId: target.executionHostId }
        : undefined,
    [target]
  )
  if (tab === 'explorer') {
    return <FileExplorer />
  }
  if (tab === 'source-control') {
    return target ? <BotProjectSourceControl target={target} /> : null
  }
  if (tab === 'checks') {
    return <ChecksPanel />
  }
  return vaultWorkspace ? (
    <AiVaultPanel workspace={vaultWorkspace} />
  ) : (
    <AiVaultSidebarPanel
      focusSearch={focusVaultSearch}
      onFocusSearchHandled={onVaultSearchFocusHandled}
    />
  )
}
