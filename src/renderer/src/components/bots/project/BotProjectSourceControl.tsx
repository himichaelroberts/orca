import { useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { useWorktreeById } from '@/store/workspaces/selection/use-selected-worktree'
import { resolveReviewRepository } from '@/lib/source-control/review/review-owner'
import { useTranslate } from '@/i18n/use-translate'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import { SourceControlPanel } from '@/components/right-sidebar/source-control/panel/panel'
import {
  SourceControlScopeProvider,
  type SourceControlScope
} from '@/components/right-sidebar/source-control/panel/worktree-scope'
import { SourceControlHeaderActionsSlot } from '@/components/right-sidebar/source-control/panel/header-actions-slot'
import { useWorktreeGitStatusObservation } from '@/components/right-sidebar/source-control/sync/use-worktree-git-status-observation'
import { sourceControlFileWatchRuntimeEnvironmentId } from '@/components/right-sidebar/source-control/sync/worktree-git-owner-target'
import { useSourceControlWatchConsumer } from '@/components/editor/external-changes/watching/source-control-watch-consumers'
import { attachedWorktreeOwnerKey } from '@/components/right-sidebar/folder-workspaces/folder-workspace-attached-worktrees'
import type { PanelTarget } from '@/components/right-sidebar/panel-target/panel-target'
import { BotProjectUnavailable } from './BotProjectUnavailable'

/** One worktree's Source Control, as a folder workspace's card shows it, for the pinned target only. */
export function BotProjectSourceControl({ target }: { target: PanelTarget }): React.JSX.Element {
  const t = useTranslate()
  const worktree = useWorktreeById(target.worktreeId, target.executionHostId)
  const repos = useAppStore((s) => s.repos)
  const owner = useMemo<SourceControlScope | null>(() => {
    const repo = worktree ? resolveReviewRepository(repos, worktree) : null
    return worktree && repo
      ? {
          worktreeId: worktree.id,
          repoId: worktree.repoId,
          executionHostId: target.executionHostId,
          worktree,
          attachedAt: 0,
          repo,
          placementWorkspaceId: target.placementWorkspaceId
        }
      : null
  }, [repos, target.executionHostId, target.placementWorkspaceId, worktree])
  if (!owner) {
    return (
      <BotProjectUnavailable
        reason={t('bots.project.unavailable.noRepo', 'This project’s repository isn’t known here.')}
      />
    )
  }
  return <ScopedSourceControl owner={owner} />
}

function ScopedSourceControl({ owner }: { owner: SourceControlScope }): React.JSX.Element {
  const t = useTranslate()
  const id = owner.worktreeId
  const huge = useAppStore((s) => s.gitStatusHugeByWorktree[id])
  const connected = useAppStore(
    (s) =>
      !owner.repo.connectionId ||
      s.sshConnectionStates.get(owner.repo.connectionId)?.status === 'connected'
  )
  useWorktreeGitStatusObservation(owner, { enabled: connected })
  const watchRuntimeEnvironmentId = useAppStore((s) =>
    sourceControlFileWatchRuntimeEnvironmentId(s, owner)
  )
  useSourceControlWatchConsumer(
    attachedWorktreeOwnerKey(owner),
    connected && !huge && !isFolderRepo(owner.repo) && watchRuntimeEnvironmentId !== undefined
      ? {
          worktreeId: id,
          worktreePath: owner.worktree.path,
          connectionId: owner.repo.connectionId ?? undefined,
          runtimeEnvironmentId: watchRuntimeEnvironmentId
        }
      : null
  )
  const panel = useMemo(() => <SourceControlPanel />, [])
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null)
  if (!connected) {
    return (
      <BotProjectUnavailable
        reason={t(
          'auto.components.rightSidebar.FolderWorkspaceSourceControl.reconnect',
          'Reconnect to see this worktree’s changes.'
        )}
      />
    )
  }
  return (
    <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* The panel's filter, Graph and overflow buttons portal here, as into a folder card's header. */}
      <div
        ref={setActionsSlot}
        className="flex h-8 shrink-0 items-center justify-end gap-0.5 px-2"
      />
      <SourceControlHeaderActionsSlot.Provider value={actionsSlot}>
        <SourceControlScopeProvider owner={owner}>{panel}</SourceControlScopeProvider>
      </SourceControlHeaderActionsSlot.Provider>
    </div>
  )
}
