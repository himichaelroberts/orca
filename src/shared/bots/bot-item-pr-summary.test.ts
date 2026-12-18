import { expect, it } from 'vitest'
import { botItemPrSummary } from './bot-item-pr-summary'
import type { BotItemLinkView } from './bot-items'

const now = 1_000_000_000
const read = {
  shown: true as const,
  ref: 'example-org/widgets#12',
  number: 12,
  url: 'https://github.com/example-org/widgets/pull/12',
  state: 'open' as const,
  checks: 'success',
  review: 'APPROVED',
  title: 'Retry on 503',
  checkedAt: now - 60_000
}

it('shows one PR however it is linked, and never an approved, passing open PR as clean', () => {
  const links: BotItemLinkView[] = [
    { kind: 'pr', ref: 'Example-Org/Widgets#12', pr: null },
    { kind: 'url', ref: 'https://github.com/example-org/widgets/pull/12' },
    {
      kind: 'dispatch',
      ref: 'ctx_1',
      latest: null,
      title: null,
      state: 'completed',
      host: null,
      startedAt: null,
      settledAt: null,
      report: null,
      pr: read
    }
  ]
  const { entries, open } = botItemPrSummary(links, now)
  expect(entries).toHaveLength(1)
  expect(open).toMatchObject({
    key: 'example-org/widgets#12',
    checks: 'passing',
    review: 'approved',
    stale: false,
    feedback: 'not_checked'
  })
})
