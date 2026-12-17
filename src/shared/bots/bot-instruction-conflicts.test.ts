import { describe, expect, it } from 'vitest'
import { findBotInstructionConflicts } from './bot-instruction-conflicts'

const MARKERS = `## How I mark items

Start a title with 🕒 when it waits on someone else, ✅ when it is done, and 🔥 when it is urgent; Orca's item status is separate.`

describe('findBotInstructionConflicts', () => {
  it('flags a shared heading SOUL.md repeats, ignoring case and punctuation', () => {
    const soul = `I review pull requests.\n\n## how I mark items:\n\nSomething else entirely.`
    expect(findBotInstructionConflicts([{ name: 'Conventions', text: MARKERS }], soul)).toEqual([
      {
        bundle: 'Conventions',
        heading: 'How I mark items',
        soulHeading: 'how I mark items:',
        kind: 'same-heading'
      }
    ])
  })

  it('flags a near-duplicate section under another heading', () => {
    const soul = MARKERS.replace('## How I mark items', '## Item titles').replace('urgent', 'hot')
    const [conflict] = findBotInstructionConflicts([{ name: 'Conventions', text: MARKERS }], soul)
    expect(conflict).toMatchObject({ soulHeading: 'Item titles', kind: 'similar-text' })
  })

  it('treats an untitled bundle as one section named after it, and skips fenced headings', () => {
    const untitled = MARKERS.replace('## How I mark items\n\n', '')
    expect(
      findBotInstructionConflicts([{ name: 'Markers', text: untitled }], MARKERS)[0]
    ).toMatchObject({ heading: 'Markers', kind: 'similar-text' })
    const fenced = '```md\n## How I mark items\n```'
    expect(findBotInstructionConflicts([{ name: 'Docs', text: fenced }], MARKERS)).toEqual([])
  })

  it('stays quiet for unrelated sections and an empty SOUL.md', () => {
    const soul = '## Never\n\nNever push to main or merge without review from the owner first.'
    expect(findBotInstructionConflicts([{ name: 'C', text: MARKERS }], soul)).toEqual([])
    expect(findBotInstructionConflicts([{ name: 'C', text: MARKERS }], null)).toEqual([])
  })
})
