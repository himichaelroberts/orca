// Every new GitHub object on a routed pull request reaches its bot once: it folds into a wake that
// hasn't started yet, or starts one. Dedupe is by object id in the ledger, never by review or thread.
import type { AutomationRunEvent } from '../../../shared/automation-event-triggers'
import type { Automation } from '../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import {
  isPrFeedbackKind,
  prFeedbackObjectId,
  type PrFeedbackFacts,
  type PrFeedbackKind
} from '../../../shared/pr-feedback/pr-feedback-facts'
import type { PrFeedbackGitHub, PrFeedbackObject, PrHead } from './pr-feedback-github'
import { prRouteOf } from './pr-feedback-routes'
import type { PrFeedbackObjectInput, PrFeedbackOutcome } from './pr-feedback-tables'

/** Long enough for a review and the inline comments GitHub sends with it to arrive together. */
export const PR_FEEDBACK_SETTLE_MS = 4_000

export type PrFeedbackLedger = {
  prFeedbackAdmit(input: PrFeedbackObjectInput): Promise<boolean>
  prFeedbackReadUntil(botId: string, subject: string): Promise<number | null>
  prFeedbackMarkRead(botId: string, subject: string, until: number): Promise<void>
  prFeedbackForget(
    key: Pick<PrFeedbackObjectInput, 'botId' | 'subject' | 'kind' | 'objectId'>
  ): Promise<void>
}

/** What a route knows about an object before it may wake the bot. */
export type PrFeedbackCandidate = {
  botId: string
  subject: string
  automationId: string
  event: AutomationRunEvent
  object: PrFeedbackObject | null
  head: PrHead | null
}

/** Keeps an object from the bot (self, noise, a held self-post) or lets it wake it. */
export type PrFeedbackScreen = (
  candidate: PrFeedbackCandidate
) => PrFeedbackOutcome | Promise<PrFeedbackOutcome>

export type PrFeedbackAdmissionDeps = {
  ledger: () => Promise<PrFeedbackLedger | null>
  github: PrFeedbackGitHub
  automations: () => readonly Automation[]
  run: (automationId: string, event: AutomationRunEvent) => Promise<AutomationRun | null>
  /** A run on this subject that a new object can still fold into: unfinished and not yet sent. */
  hasFoldableRun: (automationId: string, subject: string) => boolean
  screen: PrFeedbackScreen
  now: () => number
  wait: (ms: number) => Promise<void>
  warn: (message: string, error?: unknown) => void
  settleMs?: number
}

function factsOf(
  kind: PrFeedbackKind,
  objectId: string,
  object: PrFeedbackObject | null,
  head: PrHead | null
): PrFeedbackFacts {
  const eventCommit = object?.eventCommit
  const headNow = head?.headSha
  return {
    kind,
    objectId,
    ...(object?.reviewId ? { reviewId: object.reviewId } : {}),
    ...(eventCommit ? { eventCommit } : {}),
    ...(headNow ? { headNow } : {}),
    ...(eventCommit && headNow && eventCommit !== headNow ? { stale: true as const } : {}),
    ...(object?.authorType ? { authorType: object.authorType } : {})
  }
}

export class PrFeedbackAdmission {
  private readonly holds = new Map<string, Promise<void>>()

  constructor(private readonly deps: PrFeedbackAdmissionDeps) {}

  /** A trigger delivery's run: a route's events pass admission first; any other runs as before. */
  async deliver(automationId: string, event: AutomationRunEvent): Promise<AutomationRun | null> {
    const automation = this.deps.automations().find((entry) => entry.id === automationId)
    const route = automation ? prRouteOf(automation) : null
    const objectId = prFeedbackObjectId(event.key)
    if (!route || !isPrFeedbackKind(event.event) || !objectId) {
      return await this.deps.run(automationId, event)
    }
    const [object, head] = await Promise.all([
      this.deps.github.object(route.subject, event.event, objectId).catch((error: unknown) => {
        this.deps.warn('[pr-feedback] could not read the object', error)
        return null
      }),
      this.deps.github.head(route.subject).catch(() => null)
    ])
    return await this.admit(route, automationId, event.event, objectId, event, object, head)
  }

  /**
   * Objects the route missed while nothing listened, read once: on start and after it moved. A
   * route's first read only marks where it starts; feedback from before it existed is not new.
   */
  async catchUp(automation: Automation): Promise<number> {
    const route = prRouteOf(automation)
    const ledger = await this.deps.ledger()
    if (!route || !ledger) {
      return 0
    }
    const startedAt = this.deps.now()
    const since = await ledger.prFeedbackReadUntil(route.botId, route.subject)
    if (since === null) {
      await ledger.prFeedbackMarkRead(route.botId, route.subject, startedAt)
      return 0
    }
    const [objects, head] = await Promise.all([
      this.deps.github.since(route.subject, since),
      this.deps.github.head(route.subject).catch(() => null)
    ])
    let woke = 0
    for (const object of objects) {
      const rule = automation.on?.find(
        (trigger) => trigger.source === 'github' && trigger.event === object.kind
      )
      if (!rule) {
        continue
      }
      const event: AutomationRunEvent = {
        triggerId: rule.id,
        source: 'github',
        event: object.kind,
        key: `${object.kind}:${object.objectId}`,
        subject: route.subject,
        // Admitted now: a run takes no event from before its automation, and this one is new to it.
        occurredAt: this.deps.now(),
        ...(object.authorLogin ? { actor: object.authorLogin } : {}),
        ...(object.url ? { url: object.url } : {}),
        ...(object.body ? { text: object.body } : {})
      }
      const run = await this.admit(
        route,
        automation.id,
        object.kind,
        object.objectId,
        event,
        object,
        head,
        { caughtUp: true, happenedAt: object.createdAt }
      )
      if (run) {
        woke += 1
      }
    }
    await ledger.prFeedbackMarkRead(route.botId, route.subject, startedAt)
    return woke
  }

  private async admit(
    route: { botId: string; subject: string },
    automationId: string,
    kind: PrFeedbackKind,
    objectId: string,
    event: AutomationRunEvent,
    object: PrFeedbackObject | null,
    head: PrHead | null,
    extra: Pick<PrFeedbackFacts, 'caughtUp' | 'happenedAt'> = {}
  ): Promise<AutomationRun | null> {
    const facts = { ...factsOf(kind, objectId, object, head), ...extra }
    const candidate = { ...route, automationId, event, object, head }
    const outcome = await this.deps.screen(candidate)
    const ledger = await this.deps.ledger()
    const first = ledger
      ? await ledger.prFeedbackAdmit({
          botId: route.botId,
          subject: route.subject,
          kind,
          objectId,
          reviewId: facts.reviewId ?? null,
          eventCommit: facts.eventCommit ?? null,
          outcome,
          automationId,
          at: this.deps.now()
        })
      : true
    if (!first || outcome !== 'admitted') {
      return null
    }
    await this.settle(automationId, route.subject)
    try {
      return await this.deps.run(automationId, { ...event, prFeedback: facts })
    } catch (error) {
      // Never started: forgotten, so its resend or the next catch-up admits it again.
      await ledger
        ?.prFeedbackForget({ botId: route.botId, subject: route.subject, kind, objectId })
        .catch(() => undefined)
      throw error
    }
  }

  /** The first object with nothing to fold into waits briefly; the rest of its batch waits with it. */
  private settle(automationId: string, subject: string): Promise<void> {
    const held = this.holds.get(automationId)
    if (held) {
      return held
    }
    if (this.deps.hasFoldableRun(automationId, subject)) {
      return Promise.resolve()
    }
    const hold = this.deps
      .wait(this.deps.settleMs ?? PR_FEEDBACK_SETTLE_MS)
      .finally(() => this.holds.delete(automationId))
    this.holds.set(automationId, hold)
    return hold
  }
}

/** Until attribution records the agent's own posts, nothing from the owner's account wakes it: the
 *  agent posts as its owner, so the owner's own comments can't yet be told from its replies. */
export function ownerAccountIsSelf(ownerLogin: () => Promise<string | null>): PrFeedbackScreen {
  return async ({ event, object }) => {
    if (event.fromOwner) {
      return 'self'
    }
    const login = object?.authorLogin ? await ownerLogin() : null
    return login && object?.authorLogin?.toLowerCase() === login.toLowerCase() ? 'self' : 'admitted'
  }
}
