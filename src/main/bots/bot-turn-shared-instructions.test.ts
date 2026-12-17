import { describe, expect, it } from 'vitest'
import type { BotSharedBundle } from '../../shared/bots/bot-shared-instructions'
import { botMessageBody } from './bot-run-message-body'
import { createBotTurnContext } from './bot-turn-context'
import { HELD_BOT_RULES, TAKEN } from './bot-turn-rules.test-fixture'
import {
  botSharedHeld,
  botSharedUpdate,
  launchedBotTurnShared
} from './bot-turn-shared-instructions'

const bundle = (repoId: string, name: string, text: string): BotSharedBundle => ({
  repoId,
  name,
  path: `/${repoId}/.agents/INSTRUCTIONS.md`,
  text
})
const markers = bundle('m', 'Markers', 'Mark items with 🕒.')
const style = bundle('s', 'Style', 'Be brief.')

describe('botSharedUpdate', () => {
  const holding = (...bundles: BotSharedBundle[]) => launchedBotTurnShared(bundles, true, undefined)

  it('sends nothing while the agent holds the same bundles in the same order', () => {
    expect(botSharedUpdate(holding(markers, style), [markers, style])).toBeNull()
  })

  it('names an edited bundle and resends every Shared section', () => {
    const edited = { ...markers, text: 'Mark items with ⏳.' }
    const update = botSharedUpdate(holding(markers, style), [edited, style])
    expect(update?.text).toMatch(/^\[Orca shared rules update: Markers changed\. /)
    expect(update?.text).toContain('## Shared: Markers\n\nMark items with ⏳.')
    expect(update?.text).toContain('## Shared: Style\n\nBe brief.')
    expect(update?.held).toEqual(botSharedHeld([edited, style]))
  })

  it('names linked, unlinked and reordered bundles', () => {
    expect(botSharedUpdate(holding(markers), [markers, style])?.text).toContain('Style linked')
    expect(botSharedUpdate(holding(markers, style), [style, markers])?.text).toContain(
      'link order changed'
    )
    const gone = botSharedUpdate(holding(markers), [])
    expect(gone?.text).toContain('Markers unlinked')
    expect(gone?.text).toContain('no longer applies')
  })

  it('keeps the last good copy when the read failed', () => {
    expect(botSharedUpdate(holding(markers), null)).toBeNull()
  })

  it('resends to an agent whose copy is unknown, but stays quiet for a bot that never had any', () => {
    expect(botSharedUpdate(launchedBotTurnShared([], false, undefined), [])).toBeNull()
    const resumed = launchedBotTurnShared([markers], false, holding(markers))
    expect(botSharedUpdate(resumed, [markers])?.text).toContain('## Shared: Markers')
  })
})

describe('a running chat', () => {
  it('gets an edited bundle on its next turn, once', async () => {
    let now: BotSharedBundle[] = [markers]
    const context = createBotTurnContext(
      { readText: async () => null, replaceText: async () => false, writeText: async () => false },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      async () => now
    )
    context.launched(
      'chat',
      'scout',
      'scout',
      { soul: null, memory: null },
      true,
      HELD_BOT_RULES,
      false
    )
    context.sharedLaunched('chat', [markers], true)

    expect((await context.plan?.('chat', botMessageBody('hi')))?.text ?? '').not.toContain(
      'shared rules update'
    )

    now = [{ ...markers, text: 'Mark items with ⏳.' }]
    const turn = await context.plan?.('chat', botMessageBody('next'))
    expect(turn?.text).toContain('[Orca shared rules update: Markers changed.')
    expect(turn?.text).toContain('Mark items with ⏳.')
    turn?.given(TAKEN)

    const after = await context.plan?.('chat', botMessageBody('again'))
    expect(after?.text ?? '').not.toContain('shared rules update')
  })
})
