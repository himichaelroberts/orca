import * as z from 'zod'
import { lazyZodSchema } from '../../../../../../../../shared/schema/lazy-zod-schema'

const RecordedStartOptions = lazyZodSchema(() =>
  z.looseObject({
    agent: z.string().nullish(),
    resolvedWorktreeId: z.string().nullish(),
    launch: z
      .looseObject({
        capacity: z.looseObject({ version: z.literal(1) }).optional(),
        standardSubscription: z.literal(true).optional(),
        effective: z
          .looseObject({
            agent: z.string().nullish(),
            model: z.string().nullish(),
            effort: z.string().nullish()
          })
          .nullish(),
        requested: z
          .looseObject({
            agent: z.string().nullish(),
            model: z.string().nullish(),
            effort: z.string().nullish()
          })
          .nullish()
      })
      .nullish()
  })
)

export type RecordedWorkerLaunchOptions = {
  standardSubscription?: true
  agent?: string
  requestedAgent?: string
  model?: string
  effort?: string
  resolvedWorktreeId?: string
}

export function inheritedRecordedWorkerPreferences(
  prior: RecordedWorkerLaunchOptions,
  inherit: boolean
) {
  if (!inherit) {
    return {}
  }
  return {
    ...(prior.model !== undefined ? { model: prior.model } : {}),
    ...(prior.effort !== undefined ? { effort: prior.effort } : {}),
    inheritedLaunchPreferences: true as const,
    ...(prior.standardSubscription ? { inheritedCapacityStandard: true as const } : {})
  }
}

const nonEmptyOption = (value: string | null | undefined): string | undefined =>
  value?.trim() || undefined

export function parseRecordedWorkerLaunchOptions(raw: string): RecordedWorkerLaunchOptions {
  let decoded: unknown
  try {
    decoded = JSON.parse(raw)
  } catch {
    return {}
  }
  const parsed = RecordedStartOptions.safeParse(decoded)
  if (!parsed.success) {
    return {}
  }
  const requested = parsed.data.launch?.capacity
    ? parsed.data.launch.effective
    : parsed.data.launch?.requested
  const requestedAgent = nonEmptyOption(requested?.agent)
  return {
    ...(parsed.data.launch?.standardSubscription ? { standardSubscription: true as const } : {}),
    agent: nonEmptyOption(parsed.data.agent) ?? requestedAgent,
    requestedAgent,
    model: nonEmptyOption(requested?.model),
    effort: nonEmptyOption(requested?.effort),
    resolvedWorktreeId: nonEmptyOption(parsed.data.resolvedWorktreeId)
  }
}
