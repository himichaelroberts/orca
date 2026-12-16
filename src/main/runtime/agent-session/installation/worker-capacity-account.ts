import {
  usageLimitAccountSources,
  type UsageLimitAccountSourceDeps
} from './usage-limit-account-usage'
import { readPausedAccountIds } from '../../../../shared/settings/paused-accounts'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import {
  workerSubscriptionWitness,
  type WorkerSubscriptionWitness
} from './worker-capacity-subscription-witness'
import { liftAgentPermissionArgs } from '../../../../shared/agent-launch/permissions/tui-agent-permission-lift'

export type WorkerCapacityAccountRefusal = {
  refusal:
    | Extract<WorkerSubscriptionWitness, { refusal: string }>['refusal']
    | 'custom_command'
    | 'custom_args'
    | 'no_reading'
    | 'no_account_identity'
    | 'not_managed'
    | 'not_host'
    | 'paused'
    | 'cooldown'
  path?: string
}

function refuse(refusal: WorkerCapacityAccountRefusal['refusal']): WorkerCapacityAccountRefusal {
  return { refusal }
}

export async function readWorkerCapacityAccount(
  provider: 'claude' | 'codex',
  deps: Omit<UsageLimitAccountSourceDeps, 'settings'> & {
    settings: () => ReturnType<UsageLimitAccountSourceDeps['settings']> &
      Partial<
        Pick<
          GlobalSettings,
          'pausedAccounts' | 'accountCooldowns' | 'agentDefaultArgs' | 'agentCmdOverrides'
        >
      >
  },
  resolveHome: () => Promise<AgentSessionAccountHome>,
  workspacePath: string,
  env: NodeJS.ProcessEnv
) {
  const settings = deps.settings()
  if (settings.agentCmdOverrides?.[provider]?.trim()) {
    return refuse('custom_command')
  }
  // Why: Orca's own permission flag (e.g. --permission-mode auto) does not change billing; anything else might.
  if (liftAgentPermissionArgs(provider, settings.agentDefaultArgs?.[provider]).args) {
    return refuse('custom_args')
  }
  const sources = usageLimitAccountSources(deps)
  const witness = sources.accountWitness(provider)
  const home = await resolveHome()
  const configuration = await workerSubscriptionWitness(provider, home, workspacePath, env)
  if ('refusal' in configuration) {
    return configuration
  }
  const usage = await sources.accountUsage(provider, home)
  const reading = usage?.account?.read()
  const account = reading?.usageMetadata?.readingAccount
  const managed =
    provider === 'claude' ? settings.claudeManagedAccounts : settings.codexManagedAccounts
  if (!usage?.account || !reading) {
    return refuse('no_reading')
  }
  if (!account?.accountId) {
    return refuse('no_account_identity')
  }
  if (!managed?.some((candidate) => candidate.id === account.accountId)) {
    return refuse('not_managed')
  }
  if (account.runtime !== 'host' || account.wslDistro !== null) {
    return refuse('not_host')
  }
  if (readPausedAccountIds(settings, provider).has(account.accountId)) {
    return refuse('paused')
  }
  if ((settings.accountCooldowns?.[provider]?.[account.accountId] ?? 0) > Date.now()) {
    return refuse('cooldown')
  }
  const key = usage.account.key
  return {
    reading,
    account,
    stillCurrent: async (workspace = workspacePath) => {
      const currentHome = await resolveHome()
      const current = await sources.accountUsage(provider, currentHome)
      const currentConfiguration = await workerSubscriptionWitness(
        provider,
        currentHome,
        workspace,
        env
      )
      return (
        'witness' in currentConfiguration &&
        currentConfiguration.witness === configuration.witness &&
        settings === deps.settings() &&
        witness === sources.accountWitness(provider) &&
        current?.account?.key === key &&
        current.account.read() === reading
      )
    }
  }
}
