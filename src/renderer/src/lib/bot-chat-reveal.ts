// Shows one of a bot's chats on whichever computer has the bot, as a thread link and a chat link do.
import { useAppStore } from '@/store'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import { getRuntimeEnvironmentRegistration } from '@/runtime/rpc/environment-revisions/runtime-environment-revision'
import { getRuntimeEnvironmentConnectionGeneration } from '@/store/slices/runtime-status/runtime-status-connection-generation'
import type { Bot } from '../../../shared/bot-types'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import { openBotHome } from './bot-catalog'
import { botTarget } from './bot-hosts'
import {
  activateAiVaultStructuredSession,
  structuredSessionOpenFeedback
} from './agent-session/open/activate-ai-vault-structured-session'
import { pairedBotThreadOpenDeps } from './agent-session/open/open-existing-structured-session'
import { activateStructuredAgentSessionById } from './agent-session/structured-agent-session-tab-activation'
import {
  bindPendingBotThreadChat,
  bindPendingBotThreadHost
} from './agent-session/open/bot-thread-open-lifecycle'
import type { BotThreadNavigate } from './agent-session/open/bot-thread-open-navigation'

/**
 * Shows `bot`'s chat with its history on whichever computer has the bot: its home first, then the
 * chat's tab. `findSession` names the chat; with none, `onMissing` says so unless it already has.
 */
export async function revealBotChat(
  { hostId, bot }: { hostId: ExecutionHostId; bot: Bot },
  signal: AbortSignal,
  navigate: BotThreadNavigate,
  findSession: () => Promise<string | null>,
  retry: () => Promise<unknown>,
  onMissing?: () => void
): Promise<void> {
  const target = botTarget(bot)
  const environmentId = runtimeTargetEnvironmentId(target)
  const registration = environmentId ? getRuntimeEnvironmentRegistration(environmentId) : undefined
  const currentPairing = (): boolean =>
    !environmentId || getRuntimeEnvironmentRegistration(environmentId) === registration
  if (environmentId) {
    const connection = getRuntimeEnvironmentConnectionGeneration(environmentId)
    bindPendingBotThreadHost(
      signal,
      () =>
        currentPairing() && getRuntimeEnvironmentConnectionGeneration(environmentId) === connection
    )
  }
  const sessionId = await findSession()
  if (signal.aborted || !currentPairing()) {
    return
  }
  if (!sessionId) {
    onMissing?.()
    return
  }
  const workspaceId = folderWorkspaceKey(bot.folderWorkspaceId)
  bindPendingBotThreadChat(signal, {
    executionHostId: hostId,
    worktreeId: workspaceId,
    sessionId
  })
  // Home selects the paired workspace and starts its ordinary tab subscription.
  if (!navigate(() => openBotHome(bot))) {
    return
  }
  const current = (): boolean => {
    const { activeWorktreeId, activeWorkspaceExecutionHostId, activeView } = useAppStore.getState()
    return (
      !signal.aborted &&
      currentPairing() &&
      activeWorktreeId === workspaceId &&
      activeWorkspaceExecutionHostId === hostId &&
      activeView === 'terminal'
    )
  }
  await activateAiVaultStructuredSession(
    { structuredSession: { workspaceId, sessionId } },
    {
      deps: {
        ...structuredSessionOpenFeedback,
        ...pairedBotThreadOpenDeps(workspaceId, sessionId, target, signal, current, (args) =>
          navigate(() => activateStructuredAgentSessionById(args))
        )
      },
      retry
    },
    target
  )
}
