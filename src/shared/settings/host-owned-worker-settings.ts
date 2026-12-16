import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { WorkerCapacityPolicySchema } from '../orchestration/worker-capacity-policy'
import { NESTED_WORKER_MAX_DEPTH_DEFAULT } from '../orchestration/workers/nested-worker-depth'

export const HOST_WORKER_SETTING_SHAPE = {
  workerCapacityPolicy: WorkerCapacityPolicySchema,
  nestedWorkerMaxDepth: lazyZodSchema(() => z.number().int().min(1)),
  orchestrationWorkerAutoReleaseEnabled: lazyZodSchema(() => z.boolean()),
  orchestrationCoordinatorApprovalsEnabled: lazyZodSchema(() => z.boolean())
}

export const HOST_WORKER_SETTING_DEFAULTS = {
  workerCapacityPolicy: { version: 1 as const, enabled: false, candidates: [] },
  nestedWorkerMaxDepth: NESTED_WORKER_MAX_DEPTH_DEFAULT,
  orchestrationWorkerAutoReleaseEnabled: true,
  orchestrationCoordinatorApprovalsEnabled: false
}
