import { readFile, realpath } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { parse as parseToml } from 'smol-toml'
import {
  agentSessionAccountHomePath,
  type AgentSessionAccountHome
} from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { CLAUDE_NON_SUBSCRIPTION_ENV } from '../../../claude/structured/lifecycle/claude-structured-acquisition-message'
import { isRecord } from '../../../../shared/agent-status/child-work/agent-status-child-work-value-guards'

function nonSubscriptionEnvironment(env: Record<string, unknown>): boolean {
  return Object.entries(env).some(
    ([key, value]) =>
      typeof value === 'string' &&
      value.trim() &&
      (CLAUDE_NON_SUBSCRIPTION_ENV.some((name) => name === key.toUpperCase()) ||
        /^(OPENAI|CODEX|AZURE_OPENAI)_(API_KEY|BASE_URL|API_BASE|API_HOST|MODEL_PROVIDER)$/.test(
          key.toUpperCase()
        ))
  )
}

async function configText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    return error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
      ? ''
      : undefined
  }
}

function subscriptionConfig(provider: 'claude' | 'codex', raw: string): boolean {
  try {
    const config: unknown = raw ? (provider === 'claude' ? JSON.parse(raw) : parseToml(raw)) : {}
    if (!isRecord(config)) {
      return false
    }
    if (provider === 'claude') {
      return (
        !config.apiKeyHelper &&
        !config.awsAuthRefresh &&
        !config.awsCredentialExport &&
        config.forceLoginMethod !== 'console' &&
        (!config.env || (isRecord(config.env) && !nonSubscriptionEnvironment(config.env)))
      )
    }
    return (
      (!config.model_provider || config.model_provider === 'openai') &&
      !config.profile &&
      (!config.model_providers ||
        (isRecord(config.model_providers) && !config.model_providers.openai)) &&
      (!config.forced_login_method || config.forced_login_method === 'chatgpt')
    )
  } catch {
    return false
  }
}

export type WorkerSubscriptionWitness =
  | { witness: string }
  | { refusal: 'auth_env' | 'account_home' | 'provider_config' | 'project_config'; path?: string }

/** Provider configuration that changes billing cannot borrow a managed account's subscription meter. */
export async function workerSubscriptionWitness(
  provider: 'claude' | 'codex',
  home: AgentSessionAccountHome,
  workspacePath: string,
  env: NodeJS.ProcessEnv,
  systemHome = homedir()
): Promise<WorkerSubscriptionWitness> {
  if (nonSubscriptionEnvironment(env)) {
    return { refusal: 'auth_env' }
  }
  const path = agentSessionAccountHomePath(home)
  if (!path) {
    return { refusal: 'account_home' }
  }
  const configs = new Map<string, string>()
  for (const config of new Set([
    join(path, provider === 'claude' ? 'settings.json' : 'config.toml'),
    join(systemHome, provider === 'claude' ? '.claude/settings.json' : '.codex/config.toml')
  ])) {
    const raw = await configText(config)
    if (raw === undefined || !subscriptionConfig(provider, raw)) {
      return { refusal: 'provider_config', path: config }
    }
    configs.set(config, raw)
  }
  const witness = createHash('sha256')
    .update(JSON.stringify([...configs]))
    .digest('hex')
  const files =
    provider === 'claude'
      ? ['.claude/settings.json', '.claude/settings.local.json']
      : ['.codex/config.toml']
  for (const root of new Set([
    workspacePath,
    await realpath(workspacePath).catch(() => workspacePath)
  ])) {
    // Why: every workspace under home reaches the user config, so ancestors are judged by content, not presence.
    // Validate-only: hashing them would tie the witness to one checkout and fail admission in the new worktree.
    for (let directory = root; ; directory = dirname(directory)) {
      for (const file of files) {
        const config = join(directory, file)
        if (configs.has(config)) {
          continue
        }
        const raw = await configText(config)
        if (raw === undefined || !subscriptionConfig(provider, raw)) {
          return { refusal: 'project_config', path: config }
        }
      }
      if (dirname(directory) === directory) {
        break
      }
    }
  }
  return { witness }
}
