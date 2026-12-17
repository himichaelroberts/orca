// Linked instruction bundles: the always-on file a linked project gives every bot it is linked to,
// and the effective instructions view that shows each section with where it came from.

/** Beside `.agents/skills`, so one Agent Tools-shaped folder carries skills and rules for any harness;
 *  no harness loads this name on its own, so it never doubles up in a coding session. */
export const BOT_SHARED_INSTRUCTIONS_FILE = '.agents/INSTRUCTIONS.md'

export type BotSharedBundle = {
  repoId: string
  /** The project's name, made unique among the bot's bundles. */
  name: string
  /** The instruction file read. */
  path: string
  text: string
}

export type BotSharedBundleStatus = {
  repoId: string
  name: string
  /** loaded: in the preamble; none: no instruction file or an empty one; remote: on another host,
   *  which a bot can't load; missing: no longer a project; unreadable: not a real file, too large, or
   *  a read failed. */
  status: 'loaded' | 'none' | 'remote' | 'missing' | 'unreadable'
}

/** Static, so the precedence reads the same in every bot; Rules themselves stay unchanged. */
export const BOT_SHARED_PRECEDENCE =
  '[Orca: the Shared sections below come from projects linked to you, in link order, and apply to every bot they are linked to. SOUL.md wins over a shared bundle, a later bundle wins over an earlier one, and Orca Rules that apply even where SOUL.md asks still override. When SOUL.md says to skip a shared line, skip it.]'

export const botSharedHeading = (name: string): string => `## Shared: ${name}`

export function botSharedSection(bundle: Pick<BotSharedBundle, 'name' | 'text'>): string {
  return `${botSharedHeading(bundle.name)}\n\n${bundle.text.trim()}`
}

/** Where a preamble section came from. */
export type BotInstructionSource =
  | 'orca'
  | 'orca-tools'
  | 'shared-precedence'
  | 'shared'
  | 'soul'
  | 'name'
  | 'memory'
  | 'orca-rules'
  | 'linked-skills'
  | 'project'

export type BotInstructionSection = {
  source: BotInstructionSource
  /** One line naming the source, such as `SOUL.md` or `Shared: Bot conventions`. */
  label: string
  /** The file the section was read from, when it has one. */
  path?: string
  text: string
}

export type BotInstructionConflict = {
  bundle: string
  /** The heading in the bundle, as written. */
  heading: string
  /** The SOUL.md heading that repeats it. */
  soulHeading: string
  /** same-heading: the headings match once case and punctuation are dropped; similar-text: the
   *  sections' words mostly overlap. */
  kind: 'same-heading' | 'similar-text'
}

export type BotEffectiveInstructions = {
  bot: { id: string; name: string; agent: string }
  sections: BotInstructionSection[]
  bundles: BotSharedBundleStatus[]
  conflicts: BotInstructionConflict[]
}

/** The bundles' names made unique, keeping link order: a second project of one name gets ` (2)`. */
export function uniqueBundleNames<T extends { name: string }>(bundles: readonly T[]): T[] {
  const taken = new Set<string>()
  return bundles.map((bundle) => {
    const base = bundle.name.trim() || 'project'
    let name = base
    for (let n = 2; taken.has(name.toLowerCase()); n += 1) {
      name = `${base} (${n})`
    }
    taken.add(name.toLowerCase())
    return { ...bundle, name }
  })
}

export function formatBotInstructionConflict(conflict: BotInstructionConflict): string {
  const why =
    conflict.kind === 'same-heading'
      ? `SOUL.md repeats the heading "${conflict.soulHeading}"`
      : `SOUL.md's "${conflict.soulHeading}" says nearly the same thing`
  return `Shared: ${conflict.bundle} › "${conflict.heading}": ${why}. SOUL.md wins; drop one copy so they can't drift.`
}

const BUNDLE_STATUS_TEXT: Record<Exclude<BotSharedBundleStatus['status'], 'loaded'>, string> = {
  none: `no ${BOT_SHARED_INSTRUCTIONS_FILE}`,
  remote: 'on another computer; bots load only local projects',
  missing: 'no longer a project in Orca',
  unreadable: `${BOT_SHARED_INSTRUCTIONS_FILE} could not be read (a link, too large, or unreadable)`
}

export function formatBotSharedBundleStatus(bundle: BotSharedBundleStatus): string {
  return bundle.status === 'loaded'
    ? `${bundle.name}: loaded`
    : `${bundle.name}: ${BUNDLE_STATUS_TEXT[bundle.status]}`
}

/** What `orca bot instructions` prints: the preamble as the bot gets it, each section under a
 *  source line with `sources`, then linked bundles and possible conflicts. */
export function formatBotInstructions(result: BotEffectiveInstructions, sources: boolean): string {
  const body = result.sections
    .map((section) =>
      sources
        ? `── ${section.label}${section.path ? `  (${section.path})` : ''}\n${section.text}`
        : section.text
    )
    .join('\n\n')
  const notes: string[] = []
  if (sources && result.bundles.length > 0) {
    notes.push(
      [
        'Linked projects:',
        ...result.bundles.map((b) => `- ${formatBotSharedBundleStatus(b)}`)
      ].join('\n')
    )
  }
  if (result.conflicts.length > 0) {
    notes.push(
      [
        'Possible conflicts:',
        ...result.conflicts.map((c) => `- ${formatBotInstructionConflict(c)}`)
      ].join('\n')
    )
  }
  return notes.length === 0 ? body : `${body}\n\n${notes.join('\n\n')}`
}
