// Fork-only observation of GitHub pull request deliveries: which ones arrive, from whom, and what
// became of them. Local file only; text is reduced to its length and a hash.
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { ConnectorDelivery } from '../../shared/connectors/connector-cloud-contract'
import type { PrEvent } from '../../shared/connector-pr-event-contract'
import { getLogsDirectory } from '../observability/logs-directory'
import {
  createBoundedLogFileWriter,
  type BoundedLogFileWriter
} from '../observability/bounded-log-file-writer'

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
  at: number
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
    outcome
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

let writer: BoundedLogFileWriter | null = null

/** Never throws: observation must not change what a delivery does. */
export function recordPrDeliveryObservation(observation: PrDeliveryObservation | null): void {
  if (!observation) {
    return
  }
  try {
    if (!writer) {
      mkdirSync(getLogsDirectory(), { recursive: true })
    }
    writer ??= createBoundedLogFileWriter({
      filePath: join(getLogsDirectory(), PR_EVENT_OBSERVATION_FILE),
      maxBytes: 2 * 1024 * 1024,
      maxFiles: 2,
      batchWindowMs: 250,
      formatDroppedLine: (dropped) => `${JSON.stringify({ dropped })}\n`
    })
    writer.write(`${JSON.stringify(observation)}\n`)
  } catch {
    // Diagnostics only.
  }
}
