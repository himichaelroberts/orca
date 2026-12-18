// How a review bot's posts on a routed pull request read: which ones are findings that wake its
// agent and which are completion notes that stay quiet. Several voices can share one login.

export type PrBotProfile = {
  /** The GitHub login, compared case-insensitively. */
  login: string
  /** A body containing one of these wakes the agent, whatever else it says. */
  wake?: string[]
  /** A body containing one of these (and none of `wake`) stays quiet: completion or acknowledgement. */
  quiet?: string[]
  /** A review containing one of these is a full review run, so a finding it lacks was absent then. */
  runs?: string[]
}

export type PrBotProfileSettings = {
  /** Hand-edited profiles for review bots on routed PRs, each replacing a built-in one for its login. */
  prBotProfiles?: PrBotProfile[]
}

const MAX_PROFILES = 50
const MAX_PHRASES = 50
const MAX_PHRASE_LENGTH = 200

/**
 * Built in for bots any owner may meet. Cursor posts Bugbot's run summary, its inline findings and
 * any Cursor automation's verdict as one login: the summary is quiet (its findings arrive inline);
 * anything else from it wakes.
 */
export const BUILT_IN_PR_BOT_PROFILES: readonly PrBotProfile[] = [
  {
    login: 'cursor[bot]',
    quiet: ['<!-- BUGBOT_REVIEW -->', '<!-- BUGBOT_REVIEW_STALE -->'],
    runs: ['<!-- BUGBOT_REVIEW -->']
  }
]

function phrases(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }
  return value
    .slice(0, MAX_PHRASES)
    .filter(
      (entry): entry is string =>
        typeof entry === 'string' && entry.trim().length > 0 && entry.length <= MAX_PHRASE_LENGTH
    )
}

/** Settings are hand-edited: keep only well-formed profiles, bounded. */
export function normalizePrBotProfiles(value: unknown): PrBotProfile[] {
  if (!Array.isArray(value)) {
    return []
  }
  const profiles: PrBotProfile[] = []
  for (const entry of value.slice(0, MAX_PROFILES)) {
    const login: unknown = entry && typeof entry === 'object' ? Reflect.get(entry, 'login') : null
    if (typeof login !== 'string' || !login.trim() || login.length > 255) {
      continue
    }
    const wake = phrases(Reflect.get(entry, 'wake'))
    const quiet = phrases(Reflect.get(entry, 'quiet'))
    const runs = phrases(Reflect.get(entry, 'runs'))
    profiles.push({
      login: login.trim().toLowerCase(),
      ...(wake ? { wake } : {}),
      ...(quiet ? { quiet } : {}),
      ...(runs ? { runs } : {})
    })
  }
  return profiles
}

/** The owner's profiles, each replacing a built-in one for the same login. */
export function prBotProfileFor(
  login: string,
  configured: readonly PrBotProfile[] | undefined
): PrBotProfile | null {
  const key = login.trim().toLowerCase()
  return (
    normalizePrBotProfiles(configured ?? []).find((profile) => profile.login === key) ??
    BUILT_IN_PR_BOT_PROFILES.find((profile) => profile.login === key) ??
    null
  )
}

export const mentionsAny = (body: string, list: readonly string[] | undefined): boolean =>
  (list ?? []).some((phrase) => body.toLowerCase().includes(phrase.toLowerCase()))
