// Which pull requests each bot should hear review feedback on, and in which chat: one standing
// route per (bot, PR), placed in the chat of its most recently active linking item.
import {
  EVENT_ONLY_SCHEDULE,
  type AutomationConnectorEventTrigger
} from '../../../shared/automation-event-triggers'
import type { Automation } from '../../../shared/automations/automation-definition'
import { parseGitHubPrRefOrLink } from '../../../shared/bots/bot-items'
import { PR_FEEDBACK_EVENTS } from '../../../shared/pr-feedback/pr-feedback-facts'
import type { RuntimeAutomationCreateInput } from '../../runtime/integrations/automations/runtime-automation-run-context'
import type { PrRouteLinkRow } from './pr-feedback-tables'

const ROUTE_KEY_PREFIX = 'pr-route:'

export type PrRoute = {
  botId: string
  chatId: string
  /** owner/repo#n, as GitHub spells it in the first link that named it. */
  subject: string
  /** The open items in any chat of this bot that link the pull request. */
  itemUids: string[]
}

/** The route's creationKey, so a create retried after a crash returns the one it made. */
export function prRouteKey(route: Pick<PrRoute, 'botId' | 'chatId' | 'subject'>): string {
  return `${ROUTE_KEY_PREFIX}${route.botId}:${route.chatId}:${route.subject.toLowerCase()}`
}

export function isPrRouteAutomation(automation: Pick<Automation, 'creationKey'>): boolean {
  return automation.creationKey?.startsWith(ROUTE_KEY_PREFIX) === true
}

/** One route per (bot, PR), whatever the item count; rows come most recently active first. */
export function desiredPrRoutes(rows: readonly PrRouteLinkRow[]): PrRoute[] {
  const routes = new Map<string, PrRoute>()
  const ordered = [...rows].sort((a, b) => b.lastActivityAt - a.lastActivityAt)
  for (const row of ordered) {
    const subject = parseGitHubPrRefOrLink(row.subject)
    if (!subject) {
      continue
    }
    const key = `${row.botId}\u0000${subject.toLowerCase()}`
    const route = routes.get(key)
    if (route) {
      if (!route.itemUids.includes(row.itemUid)) {
        route.itemUids.push(row.itemUid)
      }
      continue
    }
    routes.set(key, { botId: row.botId, chatId: row.chatId, subject, itemUids: [row.itemUid] })
  }
  return [...routes.values()]
}

type RouteAutomation = Pick<Automation, 'id' | 'creationKey' | 'bot' | 'on'>

export type PrRouteDiff = {
  create: PrRoute[]
  /** Route automations no open item wants any more, or wants in another chat. */
  remove: RouteAutomation[]
}

/** Idempotent: applying the diff and diffing again yields nothing. */
export function diffPrRoutes(
  desired: readonly PrRoute[],
  existing: readonly RouteAutomation[]
): PrRouteDiff {
  const wanted = new Map(desired.map((route) => [prRouteKey(route), route]))
  const have = new Set<string>()
  const remove: PrRouteDiff['remove'] = []
  for (const automation of existing) {
    if (!isPrRouteAutomation(automation)) {
      continue
    }
    const key = automation.creationKey ?? ''
    if (wanted.has(key) && !have.has(key)) {
      have.add(key)
    } else {
      remove.push(automation)
    }
  }
  return { create: [...wanted].filter(([key]) => !have.has(key)).map(([, route]) => route), remove }
}

/** The bot and pull request a route automation stands for, read back from its rules. */
export function prRouteOf(
  automation: Pick<Automation, 'creationKey' | 'bot' | 'on'>
): { botId: string; subject: string } | null {
  if (!isPrRouteAutomation(automation) || !automation.bot) {
    return null
  }
  const subject = automation.on?.find(
    (rule): rule is AutomationConnectorEventTrigger => 'subject' in rule && Boolean(rule.subject)
  )?.subject
  return subject ? { botId: automation.bot.botId, subject } : null
}

export const PR_ROUTE_PROMPT = (subject: string) =>
  [
    `New review feedback on ${subject}, a pull request you own. Orca woke you because it is new and unhandled; anything else that arrived before this turn started is part of the same wake.`,
    `Read ${subject} fresh before acting: \`orca bot pr status ${subject}\` lists its reviews whole, and \`gh pr checks\` its checks. Count:`,
    '- the latest review from each human reviewer, and every comment or review a person left after that reviewer last approved: a later COMMENTED review does not revoke an approval, and an approval does not answer a later comment;',
    '- every unresolved review thread, and inline findings from review bots, even when checks are green;',
    '- reviewDecision and green checks alone never mean it is ready.',
    `Then act on what needs doing, or say why nothing does. Post on the pull request only with \`orca bot pr comment|reply ${subject}\`, never \`gh\`, and never review, approve or request changes: that is your owner's call: Orca records those as yours, so they never wake you, while your owner's comments from the same GitHub account still do.`
  ].join('\n')

/** A route's standing automation: review, inline and issue comments on one PR, run in its chat. */
export function prRouteCreateInput(route: PrRoute): RuntimeAutomationCreateInput {
  return {
    creationKey: prRouteKey(route),
    name: `PR feedback ${route.subject}`,
    prompt: PR_ROUTE_PROMPT(route.subject),
    agentId: 'claude',
    bot: {
      botId: route.botId,
      runsIn: 'chat',
      chat: { sessionId: route.chatId, homeIfGone: true },
      resultsTo: 'chat'
    },
    on: PR_FEEDBACK_EVENTS.map((event) => ({
      id: `pr-route-${event.replaceAll('_', '-')}`,
      source: 'github' as const,
      event,
      subject: route.subject
    })),
    rrule: EVENT_ONLY_SCHEDULE.rrule,
    dtstart: EVENT_ONLY_SCHEDULE.dtstart,
    enabled: true,
    reuseSession: false,
    missedRunGraceMinutes: 24 * 60
  }
}
