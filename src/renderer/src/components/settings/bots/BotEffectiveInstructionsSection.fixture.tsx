// Effective instructions with one shared bundle that SOUL.md repeats, and one project without a file.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { subscribeThroughCall } from '../../../component-fixtures/fixture-runtime-subscribe'
import type { BotEffectiveInstructions } from '../../../../../shared/bots/bot-shared-instructions'
import { BotEffectiveInstructionsSection } from './BotEffectiveInstructionsSection'

const MARKERS = '## How I mark items\n\nStart a title with 🕒 when it waits on someone else.'

const RESULT: BotEffectiveInstructions = {
  bot: { id: 'bot-builder', name: 'Bot builder', agent: 'claude' },
  sections: [
    { source: 'orca', label: 'Orca', text: 'You are Bot builder, a bot that runs in Orca.' },
    { source: 'orca-tools', label: 'Orca Tools (built in)', text: '## Tools\n\n- …' },
    {
      source: 'shared',
      label: 'Shared: conventions',
      path: '/Users/owner/globex/conventions/.agents/INSTRUCTIONS.md',
      text: `## Shared: conventions\n\n${MARKERS}`
    },
    {
      source: 'soul',
      label: 'SOUL.md',
      path: '/Users/owner/.orca/bots/bot-builder/SOUL.md',
      text: `## SOUL.md\n\nBuilds and maintains Orca bots.\n\n${MARKERS}`
    },
    { source: 'memory', label: 'MEMORY.md', text: '## MEMORY.md\n\n- 2026-12-01 Times in Eastern' },
    { source: 'orca-rules', label: 'Orca Rules (built in)', text: '## Rules\n\n- …' }
  ],
  bundles: [
    { repoId: 'conventions', name: 'conventions', status: 'loaded' },
    { repoId: 'website', name: 'website', status: 'none' }
  ],
  conflicts: [
    {
      bundle: 'conventions',
      heading: 'How I mark items',
      soulHeading: 'How I mark items',
      kind: 'same-heading'
    }
  ]
}

export const withConflict = defineFixture({
  width: 380,
  setup: () => {
    Reflect.set(window.api, 'runtime', {
      ...window.api.runtime,
      subscribe: subscribeThroughCall,
      call: async ({ method }: { method: string }) =>
        method === 'bots.instructions'
          ? { ok: true, result: RESULT }
          : { ok: false, error: { code: 'runtime_error', message: method } }
    })
  },
  render: () => (
    <div className="p-4">
      <BotEffectiveInstructionsSection bot={{ hostId: 'local', id: 'bot-builder' }} />
    </div>
  )
})
