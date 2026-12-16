import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import type {
  ProviderRateLimits,
  UsageReadingAccount
} from '../agent-usage/rate-limits/rate-limit-types'

export const WORKER_CAPACITY_RUNTIME_CAPABILITY = 'orchestration.worker-capacity.v1'
export const WORKER_CAPACITY_MAX_AGE_MS = 5 * 60 * 1000

export const WorkerCapacityPolicySchema = lazyZodSchema(() =>
  z.strictObject({
    version: z.literal(1),
    enabled: z.boolean(),
    candidates: z
      .array(
        z.strictObject({
          agent: z.enum(['claude', 'codex']),
          model: z.string().trim().min(1).max(512)
        })
      )
      .max(16)
  })
)

export type WorkerCapacityPolicy = z.infer<typeof WorkerCapacityPolicySchema>
export type WorkerCapacitySettings = { workerCapacityPolicy?: WorkerCapacityPolicy }
export type WorkerCapacityCandidate = WorkerCapacityPolicy['candidates'][number]
export type WorkerCapacityDecision = {
  version: 1
  scope: 'worker'
  reason: string
  usedPercent: number
  observedAt: number
  quotaPool: 'claude' | 'codex'
}

export const WORKER_CAPACITY_CLAUDE_FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'] as const
export const WORKER_CAPACITY_CODEX_MODELS = ['gpt-5.5', 'gpt-5.2-codex'] as const
const CLAUDE_MODEL_ID = new RegExp(
  `^claude-(${WORKER_CAPACITY_CLAUDE_FAMILIES.join('|')})-(\\d+(?:-\\d+)*)$`
)
const CLAUDE_ALIASES: readonly string[] = WORKER_CAPACITY_CLAUDE_FAMILIES
const CODEX_IDS: readonly string[] = WORKER_CAPACITY_CODEX_MODELS
const CODEX_LABELS = new Map([
  ['gpt-5.5', 'GPT-5.5'],
  ['gpt-5.2-codex', 'GPT-5.2 Codex']
])

export function workerCapacityQuotaPool(
  candidate: WorkerCapacityCandidate
): 'claude' | 'codex' | undefined {
  if (
    candidate.agent === 'claude' &&
    (CLAUDE_ALIASES.includes(candidate.model) || CLAUDE_MODEL_ID.test(candidate.model))
  ) {
    return 'claude'
  }
  if (candidate.agent === 'codex' && CODEX_IDS.includes(candidate.model)) {
    return 'codex'
  }
  return undefined
}

export type WorkerCapacityModelOption = {
  id: string
  label: string
  /** listed: supported and in the host's model listing; unsupported: a saved value routing refuses. */
  status: 'listed' | 'supported' | 'unsupported'
}

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1)

function workerCapacityModelLabel(agent: WorkerCapacityCandidate['agent'], id: string): string {
  if (agent === 'codex') {
    const name = CODEX_LABELS.get(id)
    return name ? `Codex ${name} (${id})` : id
  }
  if (CLAUDE_ALIASES.includes(id)) {
    return `Claude ${capitalize(id)} (${id})`
  }
  const match = CLAUDE_MODEL_ID.exec(id)
  return match ? `Claude ${capitalize(match[1])} ${match[2].replaceAll('-', '.')} (${id})` : id
}

/** Models a route can pick: host-listed supported ids first, then the rest, keeping a saved value. */
export function workerCapacityModelOptions(
  agent: WorkerCapacityCandidate['agent'],
  listedIds: readonly string[] | undefined,
  current = ''
): WorkerCapacityModelOption[] {
  const known = agent === 'claude' ? CLAUDE_ALIASES : CODEX_IDS
  const listed = new Set(
    (listedIds ?? []).filter((model) => workerCapacityQuotaPool({ agent, model }))
  )
  const ids = [
    ...known.filter((id) => listed.has(id)),
    ...[...listed].filter((id) => !known.includes(id)),
    ...known.filter((id) => !listed.has(id))
  ]
  const model = current.trim()
  if (model && !ids.includes(model)) {
    ids.push(model)
  }
  return ids.map((id) => ({
    id,
    label: workerCapacityModelLabel(agent, id),
    status: listed.has(id)
      ? 'listed'
      : workerCapacityQuotaPool({ agent, model: id })
        ? 'supported'
        : 'unsupported'
  }))
}

export function workerCapacityRequested(
  params: {
    capacity?: 'auto' | 'fixed'
    agent?: string
    model?: string
    effort?: string
    terminal?: string
    retryOf?: string
  },
  policy: WorkerCapacityPolicy | undefined,
  followUp = false
): boolean {
  return (
    !followUp &&
    !params.terminal &&
    !params.retryOf &&
    !params.agent &&
    !params.model &&
    !params.effort &&
    params.capacity !== 'fixed' &&
    (params.capacity === 'auto' || policy?.enabled === true)
  )
}

export function workerCapacityUsage(
  candidate: WorkerCapacityCandidate,
  reading: ProviderRateLimits | null,
  account: UsageReadingAccount,
  now: number
): { usedPercent: number; observedAt: number } | { reason: string } {
  if (
    !reading ||
    reading.status !== 'ok' ||
    reading.error ||
    reading.provider !== candidate.agent
  ) {
    return { reason: 'usage_unknown' }
  }
  const meta = reading.usageMetadata
  const quotaPool = workerCapacityQuotaPool(candidate)
  if (
    !quotaPool ||
    meta?.subscriptionQuotaPool !== quotaPool ||
    !reading.session ||
    !reading.weekly ||
    (isFable(candidate) && !reading.fableWeekly)
  ) {
    return { reason: 'quota_pool_unknown' }
  }
  const actual = meta?.readingAccount
  if (
    !account.accountId ||
    !actual ||
    actual.accountId !== account.accountId ||
    actual.runtime !== account.runtime ||
    actual.wslDistro !== account.wslDistro ||
    meta?.apiKeyBilling ||
    meta?.unverifiableOwner ||
    meta?.ownerNotSetUp ||
    meta?.failureKind ||
    (meta?.retryAtMs !== undefined && meta.retryAtMs > now)
  ) {
    return { reason: 'account_or_billing_unverified' }
  }
  if (
    !Number.isFinite(reading.updatedAt) ||
    reading.updatedAt > now ||
    now - reading.updatedAt > WORKER_CAPACITY_MAX_AGE_MS
  ) {
    return { reason: 'usage_stale' }
  }
  // Conservatively include every reported subscription pool; overage never contributes capacity.
  const windows = [
    reading.session,
    reading.weekly,
    isFable(candidate) ? reading.fableWeekly : null,
    reading.monthly,
    ...(reading.buckets ?? [])
  ].filter((w) => w != null)
  if (!windows.length) {
    return { reason: 'quota_pool_unknown' }
  }
  if (
    windows.some(
      (w) =>
        !Number.isFinite(w.usedPercent) ||
        w.usedPercent < 0 ||
        w.resetsAt === null ||
        !Number.isFinite(w.resetsAt) ||
        w.resetsAt <= now
    )
  ) {
    return { reason: 'quota_window_invalid_or_reset' }
  }
  const usedPercent = Math.max(...windows.map((w) => w.usedPercent))
  return usedPercent < 100
    ? { usedPercent, observedAt: reading.updatedAt }
    : { reason: 'quota_exhausted' }
}

export function chooseWorkerCapacity<T extends { usedPercent: number }>(
  candidates: readonly T[]
): T | undefined {
  const preferred = candidates.filter((c) => c.usedPercent < 90)
  return (preferred.length ? preferred : candidates.filter((c) => c.usedPercent < 100)).reduce<
    T | undefined
  >((best, c) => (!best || c.usedPercent < best.usedPercent ? c : best), undefined)
}

function isFable(candidate: WorkerCapacityCandidate): boolean {
  return (
    candidate.agent === 'claude' &&
    (candidate.model === 'fable' || candidate.model.startsWith('claude-fable-'))
  )
}
