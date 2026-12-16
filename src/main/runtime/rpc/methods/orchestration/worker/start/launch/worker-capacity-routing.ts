import {
  capacityRoutingEnabled,
  capacityRefusal,
  type WorkerCapacityCandidateRefusal
} from './worker-capacity-admission'
import {
  chooseWorkerCapacity,
  workerCapacityUsage,
  WorkerCapacityPolicySchema,
  WORKER_CAPACITY_MAX_AGE_MS,
  type WorkerCapacityDecision
} from '../../../../../../../../shared/orchestration/worker-capacity-policy'
import { finishedListingIds } from '../../../../../../../../shared/agent-session/options/model-catalog/structured-agent-session-listing-verified-ids'
import type { OrcaRuntimeService } from '../../../../../../orca-runtime'
import type { WorkerStartInput } from '../worker-start-input'
import { preflightWorkerLaunchMode } from './worker-agent-host-preflight'
import { resolveLocalWorkerStartLaunch } from './worker-opencode-model-preflight'
import {
  decideWorkerStartMode,
  readWorkerStartModeSettings
} from '../../../structured-workers/orchestration-worker-start-mode'

export async function prepareLocalCapacityWorkerLaunch(
  args: Omit<Parameters<typeof routeWorkerByCapacity>[0], 'agent'> & {
    followUp: boolean
    targetLabel: Parameters<typeof resolveLocalWorkerStartLaunch>[0]['targetLabel']
    resolveTarget: Parameters<typeof resolveLocalWorkerStartLaunch>[0]['resolveTarget']
  }
) {
  const capacity = capacityRoutingEnabled(args.runtime, args.params, args.followUp)
    ? await routeWorkerByCapacity(args)
    : undefined
  const params = capacity?.params ?? args.params
  const resolvedLaunch =
    capacity?.resolvedLaunch ?? (await resolveLocalWorkerStartLaunch({ ...args, params }))
  const preflight =
    capacity?.preflight ??
    (await preflightWorkerLaunchMode({
      ...args,
      params,
      agent: resolvedLaunch.agent,
      resolvedLaunch
    }))
  if (params.inheritedCapacityStandard) {
    if (preflight.mode.mode !== 'structured') {
      throw capacityRefusal('terminal_subscription_tier_unsupported')
    }
    applyStandardSubscription(preflight.launch, resolvedLaunch.agent)
  }
  return { capacity, resolvedLaunch, preflight }
}

export async function routeWorkerByCapacity(
  args: Omit<Parameters<typeof preflightWorkerLaunchMode>[0], 'resolvedLaunch' | 'agent'> & {
    createsWorktree: boolean
    existingWorktree: string
  }
) {
  const { runtime } = args
  const settings = runtime.requireStore().getSettings()
  const parsed = WorkerCapacityPolicySchema.safeParse(settings.workerCapacityPolicy)
  if (!parsed.success || !parsed.data.candidates.length) {
    throw capacityRefusal('policy_unconfigured')
  }
  const repoSelector = args.creationTarget?.repoSelector ?? args.resolvedWorktree?.repoId
  if (!repoSelector) {
    throw capacityRefusal('execution_host_unverified')
  }
  const path = args.createsWorktree
    ? await runtime.workerCapacityProjectPath(repoSelector)
    : await runtime.resolveStructuredAgentCatalogWorkspacePath(args.existingWorktree)
  if (!path) {
    throw capacityRefusal('workspace_unverified')
  }
  type Eligible = {
    usedPercent: number
    observedAt: number
    params: WorkerStartInput & { agent: 'claude' | 'codex'; model: string }
    resolvedLaunch: Awaited<ReturnType<typeof resolveLocalWorkerStartLaunch>>
    preflight: Awaited<ReturnType<typeof preflightWorkerLaunchMode>>
    account: Exclude<
      Awaited<ReturnType<OrcaRuntimeService['readWorkerCapacityAccount']>>,
      { refusal: string }
    >
  }
  const eligible: Eligible[] = []
  const reasons = new Set<string>()
  const refused: WorkerCapacityCandidateRefusal[] = []
  let nextResetAt: number | undefined
  for (const candidate of parsed.data.candidates) {
    const refuse = (reason: string, detail?: { refusal: string; path?: string }) => {
      reasons.add(reason)
      refused.push({
        agent: candidate.agent,
        model: candidate.model,
        reason,
        ...(detail ? { detail: detail.refusal } : {}),
        ...(detail?.path ? { path: detail.path } : {})
      })
    }
    try {
      const context = await runtime.detectProjectLaunchContext(repoSelector, candidate.agent)
      if (
        !context.agents.includes(candidate.agent) ||
        context.executionContext.kind !== 'host' ||
        context.executionContext.projectRuntime.status !== 'resolved' ||
        context.executionContext.projectRuntime.runtime.kind === 'wsl'
      ) {
        refuse('execution_host_or_inventory_unverified')
        continue
      }
      const account = await runtime.readWorkerCapacityAccount(candidate.agent, path)
      if ('refusal' in account) {
        refuse('launch_account_unverified', account)
        continue
      }
      for (const window of [
        account.reading.session,
        account.reading.weekly,
        account.reading.fableWeekly,
        account.reading.monthly,
        ...(account.reading.buckets ?? [])
      ]) {
        if (window?.resetsAt && window.resetsAt > Date.now()) {
          nextResetAt = Math.min(nextResetAt ?? window.resetsAt, window.resetsAt)
        }
      }
      const catalog = await runtime.structuredAgentModelCatalog()
      const listing = await catalog?.read({
        agent: candidate.agent,
        workspacePath: path,
        waitForListing: true,
        progress: false
      })
      if (
        !listing ||
        listing.origin === 'unknown' ||
        Date.now() - listing.fetchedAt > WORKER_CAPACITY_MAX_AGE_MS ||
        listing.fetchedAt > Date.now() ||
        (args.createsWorktree && listing.modelsDifferByWorkspace) ||
        !finishedListingIds(listing)?.includes(candidate.model)
      ) {
        refuse('model_inventory_unverified')
        continue
      }
      const params = { ...args.params, ...candidate }
      const resolvedLaunch = await resolveLocalWorkerStartLaunch({
        params,
        createsWorktree: args.createsWorktree,
        existingWorktree: args.existingWorktree,
        targetLabel: { flag: '--worktree', value: args.existingWorktree },
        runtime,
        resolveTarget: async () =>
          args.createsWorktree ? { repo: repoSelector } : { worktree: args.existingWorktree }
      })
      const mode = decideWorkerStartMode({
        params,
        settings: readWorkerStartModeSettings(runtime),
        chatLineage: args.chatLineage
      })
      const preflight = await preflightWorkerLaunchMode({
        ...args,
        params,
        mode,
        agent: candidate.agent,
        resolvedLaunch
      })
      if (preflight.mode.mode !== 'structured') {
        refuse('terminal_account_binding_unsupported')
        continue
      }
      const usage = workerCapacityUsage(candidate, account.reading, account.account, Date.now())
      if ('reason' in usage) {
        refuse(usage.reason)
        continue
      }
      if (!(await account.stillCurrent())) {
        refuse('launch_account_changed')
        continue
      }
      eligible.push({ ...usage, params, resolvedLaunch, preflight, account })
    } catch {
      refuse('target_preflight_unavailable')
    }
  }
  const selected = chooseWorkerCapacity(eligible)
  if (!selected) {
    throw capacityRefusal(
      [...reasons].join(', ') || 'no_eligible_candidate',
      nextResetAt,
      true,
      refused
    )
  }
  const decision: WorkerCapacityDecision = {
    version: 1,
    scope: 'worker',
    reason:
      selected.usedPercent < 90
        ? 'lowest utilization below 90%'
        : 'lowest utilization below exhaustion',
    usedPercent: selected.usedPercent,
    observedAt: selected.observedAt,
    quotaPool: selected.params.agent
  }
  selected.preflight.launch.receipt.capacity = decision
  selected.preflight.launch.receipt.requested = { agent: null, model: null, effort: null }
  applyStandardSubscription(selected.preflight.launch, selected.params.agent)
  return {
    ...selected,
    assertCurrent: async (beforeAllocation = false, worktreeId?: string) => {
      const workspace = worktreeId
        ? await runtime.resolveStructuredAgentCatalogWorkspacePath(`id:${worktreeId}`)
        : path
      const usage = workerCapacityUsage(
        selected.params,
        selected.account.reading,
        selected.account.account,
        Date.now()
      )
      if (
        settings !== runtime.requireStore().getSettings() ||
        'reason' in usage ||
        !workspace ||
        !(await selected.account.stillCurrent(workspace))
      ) {
        throw capacityRefusal('capacity_or_account_changed', undefined, beforeAllocation)
      }
    }
  }
}

function applyStandardSubscription(
  launch: Awaited<ReturnType<typeof preflightWorkerLaunchMode>>['launch'],
  agent: string | undefined
): void {
  if (agent !== 'claude' && agent !== 'codex') {
    throw capacityRefusal('subscription_tier_unsupported')
  }
  launch.preferences = {
    ...launch.preferences,
    ...(agent === 'claude' ? { fastMode: 'false' } : { serviceTier: 'default' })
  }
  launch.receipt.standardSubscription = true
}
