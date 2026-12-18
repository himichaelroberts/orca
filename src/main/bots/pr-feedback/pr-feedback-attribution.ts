// Tells the agent's own posts from its owner's on the one GitHub account they share. A receipt names
// the agent's post; a pending intent holds the event until it settles; anything else is the owner's,
// and wakes the agent, unless unattributed posts keep answering each other.
import type { PrFeedbackCandidate, PrFeedbackScreen } from './pr-feedback-admission'
import type { PrFeedbackGitHub, PrFeedbackObject } from './pr-feedback-github'
import type { PrFeedbackLoop, PrIntent } from './pr-feedback-intent-types'
import {
  objectMatchesIntent,
  POSTED_KIND,
  reconcileIntent,
  type PrIntentStore
} from './pr-feedback-post'

/** An intent this recent may still be the event's post. */
export const INTENT_MATCH_WINDOW_MS = 10 * 60_000
/** Longest a held event waits on its intent before GitHub itself is read. */
export const HOLD_MS = 2 * 60_000
/** An owner-account event this soon after the last owner-account wake may be its own answer. */
export const SELF_LOOP_WINDOW_MS = 15 * 60_000
export const SELF_LOOP_LIMIT = 2
export const SELF_LOOP_PAUSE_MS = 6 * 60 * 60_000

export type PrAttributionStore = PrIntentStore & {
  prIntentGet(intentId: string): Promise<PrIntent | null>
  prIntentReceiptFor(objectId: string): Promise<PrIntent | null>
  prIntentsOnSubject(subject: string, since: number): Promise<PrIntent[]>
  prIntentsPendingBefore(before: number): Promise<PrIntent[]>
  prFeedbackLoop(botId: string, subject: string): Promise<PrFeedbackLoop>
  prFeedbackSaveLoop(botId: string, subject: string, loop: PrFeedbackLoop): Promise<void>
}

export type PrAttributionDeps = {
  store: () => Promise<PrAttributionStore | null>
  github: PrFeedbackGitHub
  ownerLogin: () => Promise<string | null>
  /** Says on the PR's item that owner-account wakes paused, and how they resume. */
  paused: (botId: string, subject: string, until: number) => Promise<unknown>
  now: () => number
  wait: (ms: number) => Promise<void>
  holdMs?: number
}

function mayBeIntent(object: PrFeedbackObject | null, intent: PrIntent): boolean {
  if (intent.state !== 'pending') {
    return false
  }
  // Unread, only its kind is known.
  return object ? objectMatchesIntent(object, intent) : true
}

export function attributionScreen(deps: PrAttributionDeps): PrFeedbackScreen {
  const reconcileDeps = (store: PrAttributionStore) => ({
    intents: store,
    github: deps.github,
    ownerLogin: deps.ownerLogin,
    now: deps.now
  })

  const ownersAccount = async ({ event, object }: PrFeedbackCandidate): Promise<boolean> => {
    if (event.fromOwner) {
      return true
    }
    const login = object?.authorLogin ? await deps.ownerLogin() : null
    return Boolean(login && object?.authorLogin?.toLowerCase() === login.toLowerCase())
  }

  /** The agent's own post: no wake, and it proves attribution works on this PR. */
  const self = async (store: PrAttributionStore, { botId, subject }: PrFeedbackCandidate) => {
    const loop = await store.prFeedbackLoop(botId, subject)
    await store.prFeedbackSaveLoop(botId, subject, {
      ...loop,
      loops: 0,
      lastSelfAt: deps.now(),
      pausedUntil: null
    })
    return 'self' as const
  }

  /** The owner's own words: they wake the agent, unless they look like its unattributed replies. */
  const owner = async (store: PrAttributionStore, { botId, subject }: PrFeedbackCandidate) => {
    const now = deps.now()
    const loop = await store.prFeedbackLoop(botId, subject)
    if (loop.pausedUntil !== null && loop.pausedUntil > now) {
      return 'paused' as const
    }
    const answersLastWake =
      loop.lastOwnerWakeAt !== null &&
      now - loop.lastOwnerWakeAt < SELF_LOOP_WINDOW_MS &&
      !(loop.lastSelfAt !== null && loop.lastSelfAt > loop.lastOwnerWakeAt)
    const loops = answersLastWake ? loop.loops + 1 : 0
    if (loops >= SELF_LOOP_LIMIT) {
      const pausedUntil = now + SELF_LOOP_PAUSE_MS
      await store.prFeedbackSaveLoop(botId, subject, { ...loop, loops, pausedUntil })
      await deps.paused(botId, subject, pausedUntil).catch(() => undefined)
      return 'paused' as const
    }
    await store.prFeedbackSaveLoop(botId, subject, {
      ...loop,
      loops,
      lastOwnerWakeAt: now,
      pausedUntil: null
    })
    return 'admitted' as const
  }

  return async (candidate) => {
    if (!(await ownersAccount(candidate))) {
      return 'admitted'
    }
    const store = await deps.store()
    if (!store) {
      // No ledger to tell them apart: never risk the agent waking on its own words.
      return 'self'
    }
    const objectId = candidate.object?.objectId ?? null
    if (objectId && (await store.prIntentReceiptFor(objectId))) {
      return await self(store, candidate)
    }
    const kind = candidate.object?.kind ?? candidate.event.event
    const pending = (
      await store.prIntentsOnSubject(candidate.subject, deps.now() - INTENT_MATCH_WINDOW_MS)
    ).filter(
      (intent) =>
        (POSTED_KIND[intent.kind] === kind || (kind === 'review' && intent.kind === 'reply')) &&
        mayBeIntent(candidate.object, intent)
    )
    if (pending.length === 0) {
      return await owner(store, candidate)
    }
    // The webhook beat the receipt: hold it until the post's intent says whose it is.
    const held = (async () => {
      const deadline = deps.now() + (deps.holdMs ?? HOLD_MS)
      let open = pending
      while (open.length > 0 && deps.now() < deadline) {
        await deps.wait(1_000)
        const settled = await Promise.all(open.map((intent) => store.prIntentGet(intent.intentId)))
        open = open.filter((_, index) => settled[index]?.state === 'pending')
      }
      for (const intent of open) {
        await reconcileIntent(reconcileDeps(store), intent.intentId, true)
      }
      const id = objectId ?? candidate.event.key.match(/(\d+)\D*$/)?.[1] ?? null
      return id && (await store.prIntentReceiptFor(id))
        ? await self(store, candidate)
        : await owner(store, candidate)
    })()
    return { held }
  }
}

/** On start: posts whose receipt a crash lost are found on GitHub, or given up. */
export async function reconcilePendingIntents(
  deps: Pick<PrAttributionDeps, 'store' | 'github' | 'ownerLogin' | 'now'>
): Promise<void> {
  const store = await deps.store()
  if (!store) {
    return
  }
  for (const intent of await store.prIntentsPendingBefore(deps.now() - HOLD_MS)) {
    await reconcileIntent(
      { intents: store, github: deps.github, ownerLogin: deps.ownerLogin, now: deps.now },
      intent.intentId,
      true
    ).catch(() => undefined)
  }
}
