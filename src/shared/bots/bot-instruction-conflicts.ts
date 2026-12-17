// A shared bundle's section that the bot's SOUL.md repeats: the same heading, or nearly the same words.
// Deliberately shallow: it catches a convention pasted into a SOUL, not rules that disagree.
import type { BotInstructionConflict, BotSharedBundle } from './bot-shared-instructions'

type MarkdownSection = { heading: string; key: string; words: Set<string> }

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/
const FENCE = /^\s*(```|~~~)/
/** Below this many distinct words a section is too short to call a near-duplicate. */
const MIN_WORDS = 8
const SIMILAR = 0.6

const headingKey = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const wordsOf = (text: string): Set<string> =>
  new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2)
  )

/** The headed sections of a Markdown text; headings inside fenced code don't count. Text before the
 *  first heading is a section titled `untitled` when one is given. */
export function markdownSections(text: string, untitled?: string): MarkdownSection[] {
  const sections: { heading: string; body: string[] }[] =
    untitled === undefined ? [] : [{ heading: untitled, body: [] }]
  let fenced = false
  for (const line of text.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced
    }
    const match = fenced ? null : HEADING.exec(line)
    if (match) {
      sections.push({ heading: match[2], body: [] })
    } else {
      sections.at(-1)?.body.push(line)
    }
  }
  return sections.flatMap(({ heading, body }, index) => {
    const key = headingKey(heading)
    const words = wordsOf(body.join('\n'))
    // An untitled lead with no words of its own is no section.
    const empty = index === 0 && untitled !== undefined && words.size === 0
    return key && !empty ? [{ heading, key, words }] : []
  })
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size < MIN_WORDS || b.size < MIN_WORDS) {
    return 0
  }
  let shared = 0
  for (const word of a) {
    if (b.has(word)) {
      shared += 1
    }
  }
  return shared / (a.size + b.size - shared)
}

/** Each bundle section SOUL.md repeats, at most once per pair, in bundle and SOUL order. */
export function findBotInstructionConflicts(
  bundles: readonly Pick<BotSharedBundle, 'name' | 'text'>[],
  soul: string | null
): BotInstructionConflict[] {
  const soulSections = markdownSections(soul ?? '')
  if (soulSections.length === 0) {
    return []
  }
  return bundles.flatMap((bundle) =>
    markdownSections(bundle.text, bundle.name).flatMap((section) =>
      soulSections.flatMap((mine): BotInstructionConflict[] => {
        if (mine.key === section.key) {
          return [
            {
              bundle: bundle.name,
              heading: section.heading,
              soulHeading: mine.heading,
              kind: 'same-heading'
            }
          ]
        }
        return overlap(section.words, mine.words) >= SIMILAR
          ? [
              {
                bundle: bundle.name,
                heading: section.heading,
                soulHeading: mine.heading,
                kind: 'similar-text'
              }
            ]
          : []
      })
    )
  )
}
