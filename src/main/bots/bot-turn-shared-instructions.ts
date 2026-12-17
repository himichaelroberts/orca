// The shared bundles a running bot chat should have, against what its agent was given: an edited,
// linked, unlinked or reordered bundle reaches the chat on its next turn, the way SOUL.md edits do.
import {
  BOT_SHARED_PRECEDENCE,
  botSharedSection,
  type BotSharedBundle
} from '../../shared/bots/bot-shared-instructions'
import { botTurnFingerprint as fingerprint } from './bot-turn-memory-update'

/** One bundle as the agent holds it. Order matters: a later bundle outranks an earlier one. */
export type BotSharedHeld = readonly { repoId: string; name: string; key: string }[]

export type BotTurnShared = {
  /** What the agent holds; null: unknown (a resume or rewind), so the next turn sends them all. */
  held: BotSharedHeld | null
  /** What the chat last had, which names what changed when `held` is unknown. */
  lastHad: BotSharedHeld | null
}

/** A bot's bundles now; null when the read failed, which keeps the last good copy. */
export type BotTurnSharedRead = (botId: string) => Promise<readonly BotSharedBundle[] | null>

export const NO_BOT_TURN_SHARED: BotTurnSharedRead = async () => []

export function botSharedHeld(bundles: readonly BotSharedBundle[]): BotSharedHeld {
  return bundles.map((bundle) => ({
    repoId: bundle.repoId,
    name: bundle.name,
    key: fingerprint(bundle.text) ?? ''
  }))
}

export function launchedBotTurnShared(
  bundles: readonly BotSharedBundle[],
  delivered: boolean,
  prior: BotTurnShared | undefined
): BotTurnShared {
  return {
    held: delivered ? botSharedHeld(bundles) : null,
    lastHad: prior?.held ?? prior?.lastHad ?? null
  }
}

const sameHeld = (a: BotSharedHeld, b: BotSharedHeld): boolean =>
  a.length === b.length &&
  a.every((entry, i) => entry.repoId === b[i].repoId && entry.key === b[i].key)

/** Which bundles changed between what the agent had and now, in words. */
function changes(had: BotSharedHeld | null, now: BotSharedHeld): string {
  if (had === null) {
    return 'here are your shared bundles as they are now'
  }
  const before = new Map(had.map((entry) => [entry.repoId, entry]))
  const after = new Set(now.map((entry) => entry.repoId))
  const edited = now.filter((e) => before.has(e.repoId) && before.get(e.repoId)?.key !== e.key)
  const linked = now.filter((e) => !before.has(e.repoId))
  const unlinked = had.filter((e) => !after.has(e.repoId))
  const kept = had.filter((e) => after.has(e.repoId)).map((e) => e.repoId)
  const keptNow = now.filter((e) => before.has(e.repoId)).map((e) => e.repoId)
  const reordered = kept.some((id, i) => id !== keptNow[i])
  const names = (entries: BotSharedHeld) => entries.map((e) => e.name).join(', ')
  return [
    edited.length > 0 ? `${names(edited)} changed` : null,
    linked.length > 0 ? `${names(linked)} linked` : null,
    unlinked.length > 0 ? `${names(unlinked)} unlinked` : null,
    reordered ? 'link order changed' : null
  ]
    .filter(Boolean)
    .join('; ')
}

/** The update the agent still needs, and what it holds once the turn is taken; null when it holds
 *  them already, the read failed, or it may hold nothing and there is nothing now. */
export function botSharedUpdate(
  entry: BotTurnShared,
  bundles: readonly BotSharedBundle[] | null
): { text: string; held: BotSharedHeld } | null {
  if (bundles === null) {
    return null
  }
  const now = botSharedHeld(bundles)
  if (entry.held !== null && sameHeld(entry.held, now)) {
    return null
  }
  // Unknown and none: a bot that never linked a bundle hears nothing on every resume.
  if (entry.held === null && now.length === 0 && (entry.lastHad?.length ?? 0) === 0) {
    return null
  }
  const what = changes(entry.held ?? entry.lastHad, now) || 'here are your shared bundles again'
  if (now.length === 0) {
    return {
      text: `[Orca shared rules update: ${what}. You have no shared bundles now; every earlier Shared section in your instructions no longer applies.]`,
      held: now
    }
  }
  return {
    text: [
      `[Orca shared rules update: ${what}. The Shared sections below replace every earlier Shared section in your instructions; SOUL.md still wins over them, and nothing else changes.]`,
      BOT_SHARED_PRECEDENCE,
      ...bundles.map(botSharedSection)
    ].join('\n\n'),
    held: now
  }
}
