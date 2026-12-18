// Keeps each bot's PR routes in step with its open items' pull request links: on start, and after
// any item write. Idempotent, so a crash mid-way converges on the next pass.
import { CONNECTOR_CLIENT_LIMITS } from '../../../shared/connectors/connector-client-limits'
import type { Automation } from '../../../shared/automations/automation-definition'
import { PR_FEEDBACK_EVENTS } from '../../../shared/pr-feedback/pr-feedback-facts'
import type { RuntimeAutomationCreateInput } from '../../runtime/integrations/automations/runtime-automation-run-context'
import {
  desiredPrRoutes,
  diffPrRoutes,
  isPrRouteAutomation,
  prRouteCreateInput,
  prRouteOf,
  type PrRoute
} from './pr-feedback-routes'
import type { PrRouteLinkRow } from './pr-feedback-tables'

/** Rules left for everything else a hello lists; routes never take the last of them. */
const TRIGGERS_KEPT_FREE = 10

export type PrRouteSyncDeps = {
  links: () => Promise<readonly PrRouteLinkRow[] | null>
  automations: () => readonly Automation[]
  /** Bots that can be routed: present, enabled, on GitHub. */
  routable: (botId: string) => boolean
  create: (input: RuntimeAutomationCreateInput) => Promise<Automation>
  remove: (automationId: string) => Promise<unknown>
  /** A route that ended for good: its read mark goes, so relinking later starts fresh. */
  forget: (botId: string, subject: string) => Promise<unknown>
  catchUp: (automation: Automation) => Promise<unknown>
  /** Says on the item that its pull request isn't heard; once per item and PR in this process. */
  unwatched: (itemUid: string, subject: string) => Promise<unknown>
  warn: (message: string, error?: unknown) => void
  debounceMs?: number
}

export type PrRouteSyncResult = { created: number; removed: number; unwatched: number }

/** The routes that fit beside every other rule a hello must list; the most recently active first. */
export function routesWithinBudget(
  desired: readonly PrRoute[],
  otherTriggers: number,
  limit: number = CONNECTOR_CLIENT_LIMITS.maxHelloTriggers
): { kept: PrRoute[]; dropped: PrRoute[] } {
  const room = Math.max(0, limit - TRIGGERS_KEPT_FREE - otherTriggers)
  const fits = Math.floor(room / PR_FEEDBACK_EVENTS.length)
  return { kept: desired.slice(0, fits), dropped: desired.slice(fits) }
}

export class PrRouteSync {
  private timer: ReturnType<typeof setTimeout> | null = null
  private running: Promise<PrRouteSyncResult | null> | null = null
  private again = false
  private readonly told = new Set<string>()

  constructor(private readonly deps: PrRouteSyncDeps) {}

  /** After an item write: one pass shortly, however many writes came. */
  schedule(): void {
    if (this.timer) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      void this.reconcile()
    }, this.deps.debounceMs ?? 1_000)
    this.timer.unref?.()
  }

  /** On start: reconcile, then read what every standing route missed while Orca was closed. */
  async start(): Promise<void> {
    await this.reconcile()
    for (const automation of this.deps.automations().filter(isPrRouteAutomation)) {
      await this.deps.catchUp(automation).catch((error: unknown) => {
        this.deps.warn('[pr-feedback] catch-up read failed', error)
      })
    }
  }

  reconcile(): Promise<PrRouteSyncResult | null> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = this.pass().finally(() => {
      this.running = null
      if (this.again) {
        this.again = false
        void this.reconcile()
      }
    })
    return this.running
  }

  private async pass(): Promise<PrRouteSyncResult | null> {
    const links = await this.deps.links().catch((error: unknown) => {
      this.deps.warn('[pr-feedback] could not read item links', error)
      return null
    })
    if (!links) {
      return null
    }
    const automations = this.deps.automations()
    const otherTriggers = automations
      .filter((automation) => !isPrRouteAutomation(automation) && automation.bot)
      .reduce((count, automation) => count + (automation.on?.length ?? 0), 0)
    const desired = desiredPrRoutes(links.filter((row) => this.deps.routable(row.botId)))
    const { kept, dropped } = routesWithinBudget(desired, otherTriggers)
    const diff = diffPrRoutes(kept, automations)
    const stays = new Set(kept.map((route) => `${route.botId}\u0000${route.subject.toLowerCase()}`))
    let removed = 0
    for (const automation of diff.remove) {
      try {
        await this.deps.remove(automation.id)
        removed += 1
        const ended = prRouteOf(automation)
        if (ended && !stays.has(`${ended.botId}\u0000${ended.subject.toLowerCase()}`)) {
          await this.deps.forget(ended.botId, ended.subject)
        }
      } catch (error) {
        this.deps.warn('[pr-feedback] could not remove a route', error)
      }
    }
    let created = 0
    for (const route of diff.create) {
      try {
        const automation = await this.deps.create(prRouteCreateInput(route))
        created += 1
        // Marks where it starts listening; a moved route reads what fell between the two.
        await this.deps.catchUp(automation)
      } catch (error) {
        this.deps.warn('[pr-feedback] could not create a route', error)
      }
    }
    for (const route of dropped) {
      const key = `${route.itemUids[0]}\u0000${route.subject}`
      if (!this.told.has(key)) {
        this.told.add(key)
        await this.deps.unwatched(route.itemUids[0], route.subject).catch(() => undefined)
      }
    }
    return { created, removed, unwatched: dropped.length }
  }
}
