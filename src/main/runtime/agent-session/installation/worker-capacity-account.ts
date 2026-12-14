import {
  usageLimitAccountSources,
  type UsageLimitAccountSourceDeps
} from './usage-limit-account-usage'
import { readPausedAccountIds } from '../../../../shared/settings/paused-accounts'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { AgentSessionAccountHome } from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { workerSubscriptionWitness } from './worker-capacity-subscription-witness'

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
  if (
    settings.agentDefaultArgs?.[provider]?.trim() ||
    settings.agentCmdOverrides?.[provider]?.trim()
  ) {
    return undefined
  }
  const sources = usageLimitAccountSources(deps)
  const witness = sources.accountWitness(provider)
  const home = await resolveHome()
  const configuration = await workerSubscriptionWitness(provider, home, workspacePath, env)
  if (!configuration) {
    return undefined
  }
  const usage = await sources.accountUsage(provider, home)
  const reading = usage?.account?.read()
  const account = reading?.usageMetadata?.readingAccount
  const managed =
    provider === 'claude' ? settings.claudeManagedAccounts : settings.codexManagedAccounts
  if (
    !usage?.account ||
    !reading ||
    !account?.accountId ||
    !managed?.some((candidate) => candidate.id === account.accountId) ||
    account.runtime !== 'host' ||
    account.wslDistro !== null ||
    readPausedAccountIds(settings, provider).has(account.accountId) ||
    (settings.accountCooldowns?.[provider]?.[account.accountId] ?? 0) > Date.now()
  ) {
    return undefined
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
        currentConfiguration === configuration &&
        settings === deps.settings() &&
        witness === sources.accountWitness(provider) &&
        current?.account?.key === key &&
        current.account.read() === reading
      )
    }
  }
}
