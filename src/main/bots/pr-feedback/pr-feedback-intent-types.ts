// What an agent's recorded GitHub post looks like, apart from the table that keeps it.
import { createHash } from 'node:crypto'

/** What the agent posts: an issue-style comment, a reply in a review thread, or a review. */
export type PrPostKind = 'comment' | 'reply' | 'review'
export type PrIntentState = 'pending' | 'published' | 'failed' | 'abandoned'

export type PrIntent = {
  intentId: string
  botId: string
  chatId: string
  subject: string
  kind: PrPostKind
  inReplyTo: string | null
  bodySha: string
  createdAt: number
  state: PrIntentState
  githubId: string | null
  reviewId: string | null
}

export type PrFeedbackLoop = {
  loops: number
  lastOwnerWakeAt: number | null
  lastSelfAt: number | null
  pausedUntil: number | null
}

/** GitHub keeps bodies as sent, apart from line endings and surrounding blank space. */
export function bodySha(body: string): string {
  return createHash('sha256').update(body.replace(/\r\n/g, '\n').trim()).digest('hex')
}
