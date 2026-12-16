import { expect, it } from 'vitest'
import {
  chooseWorkerCapacity,
  workerCapacityModelOptions,
  workerCapacityQuotaPool,
  workerCapacityRequested,
  workerCapacityUsage
} from './worker-capacity-policy'
import type { ProviderRateLimits } from '../agent-usage/rate-limits/rate-limit-types'

const now = 1_800_000_000_000
const account = { accountId: 'owner', runtime: 'host' as const, wslDistro: null }
const candidate = { agent: 'claude' as const, model: 'opus' }
const policy = { version: 1 as const, enabled: true, candidates: [candidate] }
const window = (usedPercent: number, resetsAt: number | null = now + 60_000) => ({
  usedPercent,
  resetsAt,
  windowMinutes: 300,
  resetDescription: null
})
const reading = (): ProviderRateLimits => ({
  provider: 'claude',
  status: 'ok',
  error: null,
  updatedAt: now - 300_000,
  session: window(10),
  weekly: window(99),
  usageMetadata: { readingAccount: account, subscriptionQuotaPool: 'claude' }
})

it('ranks the worst subscription window, excludes exhaustion, and keeps configured tie order', () => {
  expect(workerCapacityUsage(candidate, reading(), account, now)).toEqual({
    usedPercent: 99,
    observedAt: now - 300_000
  })
  expect(
    chooseWorkerCapacity([
      { agent: 'claude', usedPercent: 99 },
      { agent: 'codex', usedPercent: 30 }
    ])
  ).toEqual({ agent: 'codex', usedPercent: 30 })
  expect(chooseWorkerCapacity([{ usedPercent: 90 }, { usedPercent: 89.99 }])).toEqual({
    usedPercent: 89.99
  })
  expect(
    chooseWorkerCapacity([
      { id: 'first', usedPercent: 95 },
      { id: 'second', usedPercent: 95 }
    ])
  ).toEqual({ id: 'first', usedPercent: 95 })
  expect(chooseWorkerCapacity([{ usedPercent: 100 }])).toBeUndefined()
})

it('invalidates stale, reset-crossed, degraded, mismatched and unverified billing evidence', () => {
  const base = reading()
  const invalid: ProviderRateLimits[] = [
    { ...base, updatedAt: now - 300_001 },
    { ...base, updatedAt: now + 1 },
    { ...base, weekly: window(0, now) },
    { ...base, session: window(Number.NaN) },
    { ...base, status: 'fetching' },
    { ...base, status: 'error' },
    { ...base, error: 'partial result' },
    { ...base, provider: 'codex' },
    { ...base, usageMetadata: { readingAccount: { ...account, accountId: 'other' } } },
    {
      ...base,
      usageMetadata: { readingAccount: { ...account, runtime: 'wsl', wslDistro: 'Ubuntu' } }
    },
    { ...base, usageMetadata: { readingAccount: account, apiKeyBilling: true } },
    { ...base, usageMetadata: { readingAccount: account, failureKind: 'rate-limited' } },
    { ...base, usageMetadata: { readingAccount: account, retryAtMs: now + 1 } },
    { ...base, usageMetadata: {} },
    { ...base, weekly: window(100) },
    { ...base, session: null, weekly: null }
  ]
  for (const value of invalid) {
    expect(workerCapacityUsage(candidate, value, account, now)).toHaveProperty('reason')
  }
})

it('keeps manual selections and existing worker identities authoritative', () => {
  expect(workerCapacityRequested({}, undefined)).toBe(false)
  expect(workerCapacityRequested({}, policy)).toBe(true)
  expect(workerCapacityRequested({ capacity: 'auto' }, { ...policy, enabled: false })).toBe(true)
  for (const override of [
    { capacity: 'fixed' as const },
    { agent: 'codex' },
    { model: 'chosen' },
    { effort: 'high' },
    { terminal: 'worker' },
    { retryOf: 'prior' }
  ]) {
    expect(workerCapacityRequested(override, policy)).toBe(false)
  }
  expect(workerCapacityRequested({ capacity: 'auto' }, policy, true)).toBe(false)
})

it('requires the selected model pool, including Fable-specific windows, without counting paid balances', () => {
  const base = reading()
  expect(workerCapacityUsage({ ...candidate, model: 'custom-model' }, base, account, now)).toEqual({
    reason: 'quota_pool_unknown'
  })
  expect(
    workerCapacityUsage(
      candidate,
      { ...base, usageMetadata: { readingAccount: account } },
      account,
      now
    )
  ).toEqual({ reason: 'quota_pool_unknown' })
  expect(
    workerCapacityUsage({ ...candidate, model: 'claude-fable-5-5' }, base, account, now)
  ).toEqual({ reason: 'quota_pool_unknown' })
  expect(
    workerCapacityUsage(
      { ...candidate, model: 'fable' },
      {
        ...base,
        fableWeekly: window(100),
        extraUsage: {
          enabled: true,
          disabledReason: null,
          resetsAt: null,
          unit: 'credits',
          balance: 999,
          unlimited: true
        }
      },
      account,
      now
    )
  ).toEqual({ reason: 'quota_exhausted' })
})

it('offers only models the validator accepts, host-listed first, and keeps a saved unknown value', () => {
  for (const agent of ['claude', 'codex'] as const) {
    for (const option of workerCapacityModelOptions(agent, undefined)) {
      expect(workerCapacityQuotaPool({ agent, model: option.id })).toBe(agent)
    }
  }
  expect(workerCapacityModelOptions('codex', undefined)).toEqual([
    { id: 'gpt-5.5', label: 'Codex GPT-5.5 (gpt-5.5)', status: 'supported' },
    { id: 'gpt-5.2-codex', label: 'Codex GPT-5.2 Codex (gpt-5.2-codex)', status: 'supported' }
  ])
  expect(
    workerCapacityModelOptions(
      'claude',
      ['sonnet', 'claude-opus-5-5', 'default', 'gpt-5.5', 'sonnet'],
      'claude-sonet-4'
    ).map(({ id, label, status }) => `${status}:${id}:${label}`)
  ).toEqual([
    'listed:sonnet:Claude Sonnet (sonnet)',
    'listed:claude-opus-5-5:Claude Opus 5.5 (claude-opus-5-5)',
    'supported:opus:Claude Opus (opus)',
    'supported:haiku:Claude Haiku (haiku)',
    'supported:fable:Claude Fable (fable)',
    'unsupported:claude-sonet-4:claude-sonet-4'
  ])
  expect(workerCapacityModelOptions('codex', ['gpt-5.5'], 'gpt-5.5').map((o) => o.status)).toEqual([
    'listed',
    'supported'
  ])
})
