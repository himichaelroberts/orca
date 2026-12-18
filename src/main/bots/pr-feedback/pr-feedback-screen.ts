// What a route decides about one object before it may wake the bot, and how admission reads it.
import type { AutomationRunEvent } from '../../../shared/automation-event-triggers'
import type { PrFeedbackFacts } from '../../../shared/pr-feedback/pr-feedback-facts'
import type { PrFeedbackObject, PrHead } from './pr-feedback-github'
import type { PrFeedbackOutcome } from './pr-feedback-tables'

/** What a route knows about an object before it may wake the bot. */
export type PrFeedbackCandidate = {
  botId: string
  subject: string
  automationId: string
  event: AutomationRunEvent
  object: PrFeedbackObject | null
  head: PrHead | null
}

/** Whose an object turned out to be once its hold ended. */
export type PrFeedbackHeld = { held: Promise<Exclude<PrFeedbackOutcome, 'held'>> }

/** Admitted, with what the screen learned for the wake to say. */
export type PrFeedbackAdmitted = { admitted: Partial<Pick<PrFeedbackFacts, 'finding'>> }

type Settled = Exclude<PrFeedbackOutcome, 'held'> | PrFeedbackAdmitted

/** Keeps an object from the bot (self, noise, a paused self-loop), lets it wake it, or holds it
 *  until it is known whether the agent posted it. */
export type PrFeedbackScreen = (
  candidate: PrFeedbackCandidate
) => Settled | PrFeedbackHeld | Promise<Settled | PrFeedbackHeld>

export type PrFeedbackScreened = Awaited<ReturnType<PrFeedbackScreen>>

export function screenedOutcome(screened: PrFeedbackScreened): PrFeedbackOutcome {
  return typeof screened === 'string' ? screened : 'held' in screened ? 'held' : 'admitted'
}

export function screenedFacts(screened: PrFeedbackScreened): PrFeedbackAdmitted['admitted'] {
  return typeof screened === 'object' && 'admitted' in screened ? screened.admitted : {}
}
