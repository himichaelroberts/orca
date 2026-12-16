import { afterEach, expect, it, vi } from 'vitest'
import { createWorkerReleaseFixture } from '../../release/worker-release.test-fixture'
import { parseRecordedWorkerLaunchOptions } from './worker-launch-preferences'
import { routeWorkerByCapacity } from './worker-capacity-routing'

afterEach(() => vi.useRealTimers())

it('refuses an unconfigured automatic start without allocating a worker or worktree', async () => {
  const { runtime, db, call } = createWorkerReleaseFixture()
  try {
    await expect(
      call('orchestration.workerStart', {
        from: 'term_coord',
        spec: 'capacity work',
        capacity: 'auto'
      })
    ).rejects.toMatchObject({
      code: 'worker_capacity_unavailable',
      data: { effectsApplied: false }
    })
    expect(runtime.createTerminal).not.toHaveBeenCalled()
    expect(db.db.prepare('SELECT count(*) AS n FROM dispatch_contexts').get()).toEqual({ n: 0 })
  } finally {
    db.close()
  }
})

it('rehydrates the persisted effective automatic choice for retry instead of ranking again', () => {
  expect(
    parseRecordedWorkerLaunchOptions(
      JSON.stringify({
        agent: 'codex',
        resolvedWorktreeId: 'existing',
        launch: {
          standardSubscription: true,
          requested: { agent: null, model: null, effort: null },
          effective: { agent: 'codex', model: 'gpt-5.3-codex', effort: 'high' },
          capacity: { version: 1, scope: 'worker', reason: 'lowest utilization below 90%' }
        }
      })
    )
  ).toEqual({
    standardSubscription: true,
    agent: 'codex',
    requestedAgent: 'codex',
    model: 'gpt-5.3-codex',
    effort: 'high',
    resolvedWorktreeId: 'existing'
  })
})

it('preflights the concrete route and fences a changed account without reranking or allocating', async () => {
  const now = 1_800_000_000_000
  vi.useFakeTimers({ now })
  let current = true
  const settings = {
    agentDefaultSurface: 'chat',
    workerCapacityPolicy: {
      version: 1,
      enabled: true,
      candidates: [
        { agent: 'claude', model: 'opus' },
        { agent: 'codex', model: 'gpt-5.5' }
      ]
    }
  }
  const runtime = {
    requireStore: () => ({ getSettings: () => settings }),
    resolveStructuredAgentCatalogWorkspacePath: async () => '/fixture/workspace',
    detectProjectLaunchContext: async () => ({
      agents: ['claude', 'codex'],
      executionContext: {
        kind: 'host',
        projectRuntime: { status: 'resolved', runtime: { kind: 'local-host' } }
      }
    }),
    readWorkerCapacityAccount: async (agent: 'claude' | 'codex') => {
      const account = { accountId: 'managed', runtime: 'host', wslDistro: null }
      const window = (usedPercent: number) => ({
        usedPercent,
        windowMinutes: 300,
        resetsAt: now + 60_000,
        resetDescription: null
      })
      return {
        account,
        reading: {
          provider: agent,
          status: 'ok',
          error: null,
          updatedAt: now,
          session: window(10),
          weekly: window(agent === 'claude' ? 99 : 30),
          usageMetadata: { readingAccount: account, subscriptionQuotaPool: agent }
        },
        stillCurrent: async () => current
      }
    },
    structuredAgentModelCatalog: async () => ({
      read: async ({ agent }: { agent: string }) => ({
        origin: 'probe',
        fetchedAt: now,
        models: [{ id: agent === 'claude' ? 'opus' : 'gpt-5.5', efforts: [] }]
      })
    }),
    validateOrchestrationAgentLauncher: () => {},
    getStructuredAgentSessionCreateSupport: async () => ({ supported: true })
  }
  const routed = await routeWorkerByCapacity({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: stand-ins cover execution-host I/O; resolver and launch preflight run unchanged.
    runtime: runtime as never,
    params: { from: 'coordinator', spec: 'work', capacity: 'auto' },
    createsWorktree: false,
    existingWorktree: 'id:workspace',
    resolvedWorktree: { id: 'workspace', repoId: 'repo' },
    chat: null,
    mode: { mode: 'terminal', preferred: 'terminal', reason: 'user_default', detail: 'default' }
  })
  expect(routed.params.agent).toBe('codex')
  expect(routed.resolvedLaunch.launch.preferences).toEqual({
    model: 'gpt-5.5',
    serviceTier: 'default'
  })
  expect(routed.preflight.launch.receipt).toMatchObject({
    requested: { agent: null, model: null, effort: null },
    effective: { agent: 'codex', model: 'gpt-5.5', effort: null },
    capacity: { reason: 'lowest utilization below 90%', usedPercent: 30, quotaPool: 'codex' }
  })
  await routed.assertCurrent(true)
  current = false
  await expect(routed.assertCurrent(true)).rejects.toMatchObject({
    code: 'worker_capacity_unavailable',
    data: { effectsApplied: false, reason: 'capacity_or_account_changed' }
  })
})

it('keeps the summary reason and names each refused route with its cause', async () => {
  const settings = {
    workerCapacityPolicy: {
      version: 1,
      enabled: true,
      candidates: [
        { agent: 'claude', model: 'sonnet' },
        { agent: 'codex', model: 'gpt-5.5' }
      ]
    }
  }
  const runtime = {
    requireStore: () => ({ getSettings: () => settings }),
    resolveStructuredAgentCatalogWorkspacePath: async () => '/fixture/workspace',
    detectProjectLaunchContext: async () => ({
      agents: ['claude', 'codex'],
      executionContext: {
        kind: 'host',
        projectRuntime: { status: 'resolved', runtime: { kind: 'local-host' } }
      }
    }),
    readWorkerCapacityAccount: async (agent: 'claude' | 'codex') =>
      agent === 'claude'
        ? { refusal: 'project_config', path: '/fixture/.claude/settings.json' }
        : { refusal: 'not_managed' }
  }
  await expect(
    routeWorkerByCapacity({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: both routes refuse at the account read, before any other runtime call.
      runtime: runtime as never,
      params: { from: 'coordinator', spec: 'work', capacity: 'auto' },
      createsWorktree: false,
      existingWorktree: 'id:workspace',
      resolvedWorktree: { id: 'workspace', repoId: 'repo' },
      chat: null,
      mode: { mode: 'terminal', preferred: 'terminal', reason: 'user_default', detail: 'default' }
    })
  ).rejects.toMatchObject({
    code: 'worker_capacity_unavailable',
    message:
      'No eligible worker capacity route: launch_account_unverified [claude/sonnet launch_account_unverified:project_config (/fixture/.claude/settings.json); codex/gpt-5.5 launch_account_unverified:not_managed]. Choose an explicit --agent and --model or refresh usage on the execution host.',
    data: {
      effectsApplied: false,
      reason: 'launch_account_unverified',
      candidates: [
        {
          agent: 'claude',
          model: 'sonnet',
          reason: 'launch_account_unverified',
          detail: 'project_config',
          path: '/fixture/.claude/settings.json'
        },
        {
          agent: 'codex',
          model: 'gpt-5.5',
          reason: 'launch_account_unverified',
          detail: 'not_managed'
        }
      ]
    }
  })
})
