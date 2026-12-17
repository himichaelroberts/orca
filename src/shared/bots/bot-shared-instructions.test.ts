import { describe, expect, it } from 'vitest'
import { formatBotInstructions, type BotEffectiveInstructions } from './bot-shared-instructions'

const RESULT: BotEffectiveInstructions = {
  bot: { id: 'bot:scout', name: 'Scout', agent: 'claude' },
  sections: [
    { source: 'orca-tools', label: 'Orca Tools (built in)', text: '## Tools\n\n- one' },
    {
      source: 'shared',
      label: 'Shared: Conventions',
      path: '/p/conventions/.agents/INSTRUCTIONS.md',
      text: '## Shared: Conventions\n\n## How I mark items\n\nUse 🕒.'
    },
    {
      source: 'soul',
      label: 'SOUL.md',
      path: '/home/scout/SOUL.md',
      text: '## SOUL.md\n\n## How I mark items\n\nUse 🕒.'
    }
  ],
  bundles: [
    { repoId: 'r1', name: 'Conventions', status: 'loaded' },
    { repoId: 'r2', name: 'Release tools', status: 'none' }
  ],
  conflicts: [
    {
      bundle: 'Conventions',
      heading: 'How I mark items',
      soulHeading: 'How I mark items',
      kind: 'same-heading'
    }
  ]
}

describe('formatBotInstructions', () => {
  it('prints the sections as the bot gets them, then any conflicts', () => {
    expect(formatBotInstructions(RESULT, false)).toBe(
      [
        '## Tools\n\n- one',
        '## Shared: Conventions\n\n## How I mark items\n\nUse 🕒.',
        '## SOUL.md\n\n## How I mark items\n\nUse 🕒.',
        'Possible conflicts:\n- Shared: Conventions › "How I mark items": SOUL.md repeats the heading "How I mark items". SOUL.md wins; drop one copy so they can\'t drift.'
      ].join('\n\n')
    )
  })

  it('with sources, labels each section and lists every linked project', () => {
    const text = formatBotInstructions({ ...RESULT, conflicts: [] }, true)
    expect(text).toBe(
      [
        '── Orca Tools (built in)\n## Tools\n\n- one',
        '── Shared: Conventions  (/p/conventions/.agents/INSTRUCTIONS.md)\n## Shared: Conventions\n\n## How I mark items\n\nUse 🕒.',
        '── SOUL.md  (/home/scout/SOUL.md)\n## SOUL.md\n\n## How I mark items\n\nUse 🕒.',
        'Linked projects:\n- Conventions: loaded\n- Release tools: no .agents/INSTRUCTIONS.md'
      ].join('\n\n')
    )
  })
})
