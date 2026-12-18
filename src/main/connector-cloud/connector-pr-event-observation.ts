// Fork-only observation of GitHub pull request deliveries: which ones arrive, from whom, and what
// became of them. Local file only; text is reduced to its length and a hash.
import { createHash } from 'node:crypto'
import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { ConnectorDelivery } from '../../shared/connectors/connector-cloud-contract'
import type { PrEvent } from '../../shared/connector-pr-event-contract'
import { getLogsDirectory } from '../observability/logs-directory'

type TriggerDelivery = Extract<ConnectorDelivery, { kind: 'trigger' }>

export const PR_EVENT_OBSERVATION_FILE = 'pr-event-observations.ndjson'

export type PrDeliveryObservation = {
  at: number
  via: 'trigger' | 'pr_event'
  deliveryId?: string
  automationId?: string
  triggerId?: string
  /** The rule's own event kind (github.review…), as this Orca holds it; absent once the rule is gone. */
  ruleEvent?: string
  /** pr_event only: the cloud's own type. */
  type?: string
  key: string
  subject?: string
  actorId?: string
  actor?: string
  fromOwner?: true
  fromAuthor?: true
  reviewState?: string
  headSha?: string
  occurredAt: number
  url?: string
  textLength: number
  textSha?: string
  outcome: string
  /** The run it reached: started (its own key), folded (another key), or a missed or skipped row. */
  run?: { id: string; status: string; occurrenceCount: number; startedBy?: string }
}

function runFacts(run: unknown): Pick<PrDeliveryObservation, 'run'> {
  const field = (value: unknown, name: string): unknown =>
    value && typeof value === 'object' && name in value
      ? (value as Record<string, unknown>)[name]
      : undefined
  const id = field(run, 'id')
  const status = field(run, 'status')
  if (typeof id !== 'string' || typeof status !== 'string') {
    return {}
  }
  const count = field(run, 'occurrenceCount')
  const startedBy = field(field(run, 'event'), 'key')
  return {
    run: {
      id,
      status,
      occurrenceCount: typeof count === 'number' ? count : 1,
      ...(typeof startedBy === 'string' ? { startedBy } : {})
    }
  }
}

function textFacts(
  text: string | undefined
): Pick<PrDeliveryObservation, 'textLength' | 'textSha'> {
  if (!text) {
    return { textLength: 0 }
  }
  return {
    textLength: text.length,
    textSha: createHash('sha256').update(text).digest('hex').slice(0, 12)
  }
}

export function observeTriggerDelivery(
  delivery: TriggerDelivery,
  ruleEvent: string | undefined,
  outcome: string,
  at: number,
  run?: unknown
): PrDeliveryObservation | null {
  const { event } = delivery
  if (delivery.conversation.source !== 'github' || event.webhook !== undefined) {
    return null
  }
  return {
    at,
    via: 'trigger',
    deliveryId: delivery.deliveryId,
    automationId: delivery.automationId,
    triggerId: delivery.triggerId,
    ...(ruleEvent ? { ruleEvent } : {}),
    key: event.key,
    ...(event.subject ? { subject: event.subject } : {}),
    actorId: event.actorId,
    ...(event.actor ? { actor: event.actor } : {}),
    ...(event.fromOwner ? { fromOwner: true as const } : {}),
    ...(event.pr ? { headSha: event.pr.headSha } : {}),
    occurredAt: event.occurredAt,
    ...(event.url ? { url: event.url } : {}),
    ...textFacts(event.text),
    outcome,
    ...runFacts(run)
  }
}

export function observePrEvent(
  deliveryId: string,
  event: PrEvent,
  outcome: string,
  at: number
): PrDeliveryObservation {
  return {
    at,
    via: 'pr_event',
    deliveryId,
    type: event.type,
    key: event.key,
    subject: `${event.repo.fullName}#${event.number}`,
    ...(event.actor ? { actor: event.actor } : {}),
    ...(event.fromAuthor ? { fromAuthor: true as const } : {}),
    ...(event.reviewState ? { reviewState: event.reviewState } : {}),
    headSha: event.headSha,
    occurredAt: event.occurredAt,
    ...(event.url ? { url: event.url } : {}),
    ...textFacts(event.text),
    outcome
  }
}

const MAX_BYTES = 2 * 1024 * 1024
// One append at a time, so lines keep their order and rotation never races a write.
let writing: Promise<void> = Promise.resolve()

async function append(line: string): Promise<void> {
  const dir = getLogsDirectory()
  const file = join(dir, PR_EVENT_OBSERVATION_FILE)
  await mkdir(dir, { recursive: true })
  const size = await stat(file).then(
    (info) => info.size,
    () => 0
  )
  if (size + line.length > MAX_BYTES) {
    await rename(file, `${file}.1`).catch(() => undefined)
  }
  await appendFile(file, line, { mode: 0o600 })
}

/** Never throws: observation must not change what a delivery does. */
export function recordPrDeliveryObservation(observation: PrDeliveryObservation | null): void {
  if (!observation) {
    return
  }
  const line = `${JSON.stringify(observation)}\n`
  writing = writing.then(() => append(line)).catch(() => undefined)
}
