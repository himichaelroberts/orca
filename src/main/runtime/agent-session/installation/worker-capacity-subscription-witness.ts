import { readFile, stat, realpath } from 'node:fs/promises'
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

/** Unmodeled project/provider configuration cannot borrow a managed account's subscription meter. */
export async function workerSubscriptionWitness(
  provider: 'claude' | 'codex',
  home: AgentSessionAccountHome,
  workspacePath: string,
  env: NodeJS.ProcessEnv,
  systemHome = homedir()
): Promise<string | undefined> {
  if (nonSubscriptionEnvironment(env)) {
    return undefined
  }
  const path = agentSessionAccountHomePath(home)
  if (!path) {
    return undefined
  }
  const configs = [
    ...new Set([
      join(path, provider === 'claude' ? 'settings.json' : 'config.toml'),
      join(systemHome, provider === 'claude' ? '.claude/settings.json' : '.codex/config.toml')
    ])
  ]
  const contents = await Promise.all(configs.map(configText))
  if (contents.some((raw) => raw === undefined || !subscriptionConfig(provider, raw))) {
    return undefined
  }
  for (const root of new Set([
    workspacePath,
    await realpath(workspacePath).catch(() => workspacePath)
  ])) {
    let directory = root
    for (;;) {
      const files =
        provider === 'claude'
          ? ['.claude/settings.json', '.claude/settings.local.json']
          : ['.codex/config.toml']
      for (const file of files) {
        const absent = await stat(join(directory, file)).then(
          () => false,
          (error: unknown) =>
            Boolean(
              error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
            )
        )
        if (!absent) {
          return undefined
        }
      }
      const parent = dirname(directory)
      if (parent === directory) {
        break
      }
      directory = parent
    }
  }
  return createHash('sha256').update(JSON.stringify(contents)).digest('hex')
}
