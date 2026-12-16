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

export function workerCapacityQuotaPool(
  candidate: WorkerCapacityCandidate
): 'claude' | 'codex' | undefined {
  if (
    candidate.agent === 'claude' &&
    (['opus', 'sonnet', 'haiku', 'fable'].includes(candidate.model) ||
      /^claude-(opus|sonnet|haiku|fable)-\d+(?:-\d+)*$/.test(candidate.model))
  ) {
    return 'claude'
  }
  if (candidate.agent === 'codex' && ['gpt-5.5', 'gpt-5.2-codex'].includes(candidate.model)) {
    return 'codex'
  }
  return undefined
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
