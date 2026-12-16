import { workerCapacityRequested } from '../../../../../../../../shared/orchestration/worker-capacity-policy'
import type { OrcaRuntimeService } from '../../../../../../orca-runtime'
import { OrchestrationError } from '../../../../../../orchestration/orchestration-error'
import type { WorkerStartInput } from '../worker-start-input'

export function capacityRoutingEnabled(
  runtime: OrcaRuntimeService,
  params: WorkerStartInput,
  followUp = false
) {
  if (!workerCapacityRequested(params, { version: 1, enabled: true, candidates: [] }, followUp)) {
    return false
  }
  try {
    return workerCapacityRequested(
      params,
      runtime.requireStore().getSettings().workerCapacityPolicy,
      followUp
    )
  } catch {
    if (params.capacity === 'auto') {
      throw capacityRefusal('policy_unavailable')
    }
    return false
  }
}

export function capacityRefusal(
  reason: string,
  nextResetAt?: number,
  effectFree = true
): OrchestrationError {
  return new OrchestrationError(
    'worker_capacity_unavailable',
    `No eligible worker capacity route: ${reason}.${nextResetAt ? ` Next observed reset: ${new Date(nextResetAt).toISOString()}.` : ''} Choose an explicit --agent and --model or refresh usage on the execution host.`,
    {
      ...(effectFree ? { effectsApplied: false } : {}),
      reason,
      ...(nextResetAt ? { nextResetAt } : {})
    }
  )
}
