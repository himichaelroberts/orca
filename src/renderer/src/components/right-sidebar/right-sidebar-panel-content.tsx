import { useAppStore } from '@/store/index'
import { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { BotChatsSkeleton } from '../bots/BotChatsSkeleton'
import type { ActiveRightSidebarTab } from '../../../../shared/ui-chrome/ui-chrome-types'
import { isBotProjectTab } from '../bots/project/bot-project-tab'
import { useBotForWorkspace } from '../bots/bot-workspace'
import { physicalWorkspaceOf } from '../../../../shared/workspace/identity/person-workspace-key'

const FileExplorer = lazy(() => import('./file-explorer/panel/FileExplorer'))
const FolderWorkspaceSourceControl = lazy(
  () => import('./folder-workspaces/FolderWorkspaceSourceControlPanel')
)
const SourceControl = lazy(() => import('./source-control/panel/SourceControl'))
const ChecksPanel = lazy(() => import('./checks-panel/ChecksPanel'))
const PortsPanel = lazy(() => import('./ports/PortsPanel'))
const AiVaultSidebarPanel = lazy(() => import('./ai-vault/panel/AiVaultSidebarPanel'))
const FolderWorkspaceWorktreesPanel = lazy(
  () => import('./folder-workspaces/FolderWorkspaceWorktreesPanel')
)
const FolderWorkspacePrChecksPanel = lazy(
  () => import('./hosted-review/folder-checks/FolderWorkspacePrChecksPanel')
)
const BotActivityPanel = lazy(() => import('../bots/BotActivityPanel'))
const BotConnectorsPanel = lazy(() => import('../bots/BotConnectorsPanel'))
const BotChatsPanel = lazy(() => import('../bots/BotChatsPanel'))
const BotPeoplePanel = lazy(() => import('../bots/people/BotPeoplePanel'))
const BotProjectPanel = lazy(() => import('../bots/project/BotProjectPanel'))

type RightSidebarPanelContentProps = {
  effectiveTab: ActiveRightSidebarTab
  rightSidebarOpen: boolean
  focusVaultSearch: boolean
  onVaultSearchFocusHandled: () => void
}

export function RightSidebarPanelContent({
  effectiveTab,
  rightSidebarOpen,
  focusVaultSearch,
  onVaultSearchFocusHandled
}: RightSidebarPanelContentProps): React.JSX.Element {
  const isFolderWorkspace = useAppStore((state) =>
    state.activeWorkspaceKey
      ? physicalWorkspaceOf(state.activeWorkspaceKey).startsWith('folder:')
      : false
  )
  // A bot's page shows Files, Source Control, Checks and Agents inside its Project tab.
  const botHomeId = useAppStore((state) =>
    isFolderWorkspace && state.activeWorktreeId ? physicalWorkspaceOf(state.activeWorktreeId) : null
  )
  const isBotPage = useBotForWorkspace(botHomeId) !== null
  const botProjectTab = isBotPage && isBotProjectTab(effectiveTab) ? effectiveTab : null
  const tab = botProjectTab ? null : effectiveTab
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      // Bot panel rows open their hover cards outside this rect's left edge, covering nothing in it.
      data-right-sidebar-panel=""
    >
      <Suspense fallback={effectiveTab === 'bot-chats' ? <BotChatsSkeleton toolbar /> : null}>
        {botProjectTab && (
          <BotProjectPanel
            tab={botProjectTab}
            focusVaultSearch={focusVaultSearch}
            onVaultSearchFocusHandled={onVaultSearchFocusHandled}
          />
        )}
        {tab === 'explorer' && <FileExplorer />}
        {tab === 'source-control' &&
          (isFolderWorkspace ? (
            rightSidebarOpen && <FolderWorkspaceSourceControl />
          ) : (
            <SourceControl />
          ))}
        {tab === 'checks' && <ChecksPanel />}
        {/* SSH forwarding needs raw ports.detect data absent from the workspace-scoped status popover. */}
        {effectiveTab === 'ports' && (
          <PortsPanel isVisible={rightSidebarOpen && effectiveTab === 'ports'} />
        )}
        {tab === 'vault' && (
          <AiVaultSidebarPanel
            focusSearch={focusVaultSearch}
            onFocusSearchHandled={onVaultSearchFocusHandled}
          />
        )}
        {effectiveTab === 'workspaces' && <FolderWorkspaceWorktreesPanel />}
        {effectiveTab === 'pr-checks' && (
          <FolderWorkspacePrChecksPanel
            isVisible={rightSidebarOpen && effectiveTab === 'pr-checks'}
          />
        )}
        {effectiveTab === 'bot-activity' && <BotActivityPanel />}
        {effectiveTab === 'bot-connectors' && <BotConnectorsPanel />}
        {effectiveTab === 'bot-chats' && <BotChatsPanel />}
        {effectiveTab === 'bot-people' && <BotPeoplePanel />}
        {/* Plugin panels render in RetainedPluginPanels, which can keep one alive while hidden. */}
      </Suspense>
    </div>
  )
}
