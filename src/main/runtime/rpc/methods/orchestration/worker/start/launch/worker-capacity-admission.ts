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

/** Why one configured route was refused; `detail` narrows the backward-compatible `reason`. */
export type WorkerCapacityCandidateRefusal = {
  agent: string
  model: string
  reason: string
  detail?: string
  path?: string
}

function describeCandidate(candidate: WorkerCapacityCandidateRefusal): string {
  const cause = [candidate.reason, candidate.detail].filter(Boolean).join(':')
  return `${candidate.agent}/${candidate.model} ${cause}${candidate.path ? ` (${candidate.path})` : ''}`
}

export function capacityRefusal(
  reason: string,
  nextResetAt?: number,
  effectFree = true,
  candidates?: WorkerCapacityCandidateRefusal[]
): OrchestrationError {
  const details = candidates?.length ? ` [${candidates.map(describeCandidate).join('; ')}]` : ''
  return new OrchestrationError(
    'worker_capacity_unavailable',
    `No eligible worker capacity route: ${reason}${details}.${nextResetAt ? ` Next observed reset: ${new Date(nextResetAt).toISOString()}.` : ''} Choose an explicit --agent and --model or refresh usage on the execution host.`,
    {
      ...(effectFree ? { effectsApplied: false } : {}),
      reason,
      ...(candidates?.length ? { candidates } : {}),
      ...(nextResetAt ? { nextResetAt } : {})
    }
  )
}
