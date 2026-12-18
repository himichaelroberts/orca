// Review bots' posts on a routed pull request: a finding wakes its agent even with checks green, a
// completion note stays quiet, and the same finding re-posted on the same commit is noise. Anything
// not positively matched as noise wakes. Everyone else's posts go on to attribution.
import { createHash } from 'node:crypto'
import {
  mentionsAny,
  prBotProfileFor,
  type PrBotProfile
} from '../../../shared/pr-feedback/pr-bot-profiles'
import {
  createBotAuthorOverrideSet,
  normalizePRCommentAuthorLogin
} from '../../../shared/source-control/review-comments/pr-bot-author-overrides'
import type { PrBotPost, PrBotRecurrence } from './pr-feedback-bot-posts'
import type { PrFeedbackObject } from './pr-feedback-github'
import type { PrFeedbackAdmitted, PrFeedbackScreen } from './pr-feedback-screen'

export type PrBotScreenDeps = {
  store: () => Promise<{ prFeedbackBotPost(post: PrBotPost): Promise<PrBotRecurrence> } | null>
  settings: () => {
    prBotProfiles?: readonly PrBotProfile[]
    prBotAuthorOverrides?: readonly string[]
  }
}

/** An inline finding's identity across posts: where it points and what it says, minus the links,
 *  commit ids and markers a bot writes fresh each time. */
export function findingFingerprint(object: PrFeedbackObject): string | null {
  if (object.kind !== 'review_comment' || !object.path) {
    return null
  }
  const text = object.body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b[0-9a-f]{7,40}\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
  return createHash('sha256')
    .update(`${object.path}\n${object.postedLine ?? ''}\n${text}`)
    .digest('hex')
    .slice(0, 32)
}

/** Only what GitHub or the owner says: a login that merely looks automated is a person, so their
 *  words are never dropped as a bot's. */
function isBotAuthor(
  object: PrFeedbackObject,
  login: string,
  profile: PrBotProfile | null,
  overrides: readonly string[] | undefined
): boolean {
  const normalized = normalizePRCommentAuthorLogin(login)
  return (
    profile !== null ||
    object.authorType === 'Bot' ||
    normalized.endsWith('[bot]') ||
    createBotAuthorOverrideSet(overrides).has(normalized)
  )
}

/** Whether a review bot wrote it, by the same rules the screen uses. */
export function isPrBotObject(
  object: PrFeedbackObject,
  settings: ReturnType<PrBotScreenDeps['settings']>
): boolean {
  const login = object.authorLogin
  return login
    ? isBotAuthor(
        object,
        login,
        prBotProfileFor(login, settings.prBotProfiles),
        settings.prBotAuthorOverrides
      )
    : false
}

export function botScreen(deps: PrBotScreenDeps, inner: PrFeedbackScreen): PrFeedbackScreen {
  return async (candidate) => {
    const { object } = candidate
    const login = object?.authorLogin
    if (!object || !login) {
      return await inner(candidate)
    }
    const settings = deps.settings()
    const profile = prBotProfileFor(login, settings.prBotProfiles)
    if (!isBotAuthor(object, login, profile, settings.prBotAuthorOverrides)) {
      return await inner(candidate)
    }
    const body = object.body
    const hasBody = body.trim().length > 0
    const store = await deps.store()
    const recurrence = store
      ? await store.prFeedbackBotPost({
          botId: candidate.botId,
          subject: candidate.subject,
          author: login,
          kind: object.kind,
          objectId: object.objectId,
          postedOn: object.postedOn ?? null,
          fingerprint: findingFingerprint(object),
          isRun:
            object.kind === 'review' &&
            hasBody &&
            (profile?.runs ? mentionsAny(body, profile.runs) : true)
        })
      : 'new'
    if (recurrence === 'same_head') {
      return 'noise'
    }
    const finding: PrFeedbackAdmitted['admitted'] =
      recurrence === 'persists' || recurrence === 'reintroduced' ? { finding: recurrence } : {}
    if (profile && mentionsAny(body, profile.wake)) {
      return { admitted: finding }
    }
    // A reply's empty review envelope, or a bot's approval: nothing for the agent to act on.
    if (object.kind === 'review' && (!hasBody || object.state === 'APPROVED')) {
      return 'noise'
    }
    if (profile && mentionsAny(body, profile.quiet)) {
      return 'noise'
    }
    if (object.kind === 'review_comment' || profile) {
      return { admitted: finding }
    }
    // An unprofiled bot's review body or PR comment: its findings, if any, arrive inline.
    return 'noise'
  }
}
