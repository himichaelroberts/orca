import { describe, expect, it } from 'vitest'
import type { Automation } from '../../../shared/automations/automation-definition'
import { PrRouteSync } from './pr-feedback-route-sync'
import type { PrRouteLinkRow } from './pr-feedback-tables'

function world() {
  let links: PrRouteLinkRow[] = []
  const automations: Automation[] = []
  const forgotten: string[] = []
  let next = 0
  const sync = new PrRouteSync({
    links: async () => links,
    automations: () => automations,
    routable: () => true,
    create: async (input) => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the sync reads only id, creationKey, bot and on, which the create input carries.
      const automation = { ...input, id: `a${(next += 1)}` } as unknown as Automation
      automations.push(automation)
      return automation
    },
    remove: async (id) =>
      automations.splice(
        automations.findIndex((entry) => entry.id === id),
        1
      ),
    forget: async (botId, subject) => forgotten.push(`${botId} ${subject}`),
    catchUp: async () => undefined,
    unwatched: async () => undefined,
    warn: () => undefined
  })
  return {
    sync,
    automations,
    forgotten,
    setLinks: (rows: PrRouteLinkRow[]) => (links = rows)
  }
}

const link = (itemUid: string, chatId: string, lastActivityAt: number): PrRouteLinkRow => ({
  botId: 'bot-1',
  chatId,
  itemUid,
  subject: 'acme/widgets#7',
  lastActivityAt
})

describe('PR routes follow open items’ links', () => {
  it('keeps one route per bot and PR while any open item links it, in its most active chat', async () => {
    const w = world()
    w.setLinks([link('i1', 'chat-1', 1), link('i2', 'chat-1', 2)])
    await w.sync.reconcile()
    expect(w.automations).toHaveLength(1)
    expect(w.automations[0].on).toHaveLength(3)
    // Converged: another pass changes nothing.
    expect(await w.sync.reconcile()).toEqual({ created: 0, removed: 0, unwatched: 0 })

    w.setLinks([link('i2', 'chat-1', 2)])
    await w.sync.reconcile()
    expect(w.automations.map((entry) => entry.id)).toEqual(['a1'])

    // The PR's most recently active item is now in another chat: the route moves there.
    w.setLinks([link('i2', 'chat-1', 2), link('i3', 'chat-2', 3)])
    await w.sync.reconcile()
    expect(w.automations.map((entry) => entry.bot?.chat?.sessionId)).toEqual(['chat-2'])
    expect(w.forgotten).toEqual([])

    w.setLinks([])
    await w.sync.reconcile()
    expect(w.automations).toHaveLength(0)
    expect(w.forgotten).toEqual(['bot-1 acme/widgets#7'])
  })
})
