import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { BotItem, BotItemLinkView } from '../../../../../shared/bots/bot-items'
import { makeTestBotItem } from '../../../../../shared/bots/bot-item.test-fixture'
import { BotItemRow } from './BotItemRow'

const now = Date.now()
const min = 60_000

function pr(
  repo: string,
  number: number,
  title: string,
  fields: {
    state?: 'open' | 'draft' | 'merged'
    checks?: string
    review?: string
    readAgo?: number
  }
): BotItemLinkView {
  return {
    kind: 'pr',
    ref: `${repo}#${number}`,
    pr: {
      shown: true,
      ref: `${repo}#${number}`,
      number,
      url: `https://github.com/${repo}/pull/${number}`,
      state: fields.state ?? 'open',
      checks: fields.checks ?? null,
      review: fields.review ?? null,
      title,
      checkedAt: now - (fields.readAgo ?? 3) * min
    }
  }
}

const failing = makeTestBotItem(31, {
  title: 'Fix token refresh race',
  lastActivityAt: now - 4 * min,
  links: [
    pr('acme/api', 812, 'Fix token refresh', {
      checks: 'failure',
      review: 'CHANGES_REQUESTED'
    }),
    { kind: 'url', ref: 'https://github.com/acme/api/pull/812' }
  ]
})
const passing = makeTestBotItem(40, {
  title: 'Bump the router',
  lastActivityAt: now - 9 * min,
  links: [pr('acme/web', 77, 'Bump router', { state: 'draft', checks: 'success' })]
})
const approved = makeTestBotItem(45, {
  title: 'Retry on 502',
  status: 'waiting',
  lastActivityAt: now - 20 * min,
  links: [
    pr('acme/api', 790, 'Retry on 502', {
      checks: 'success',
      review: 'APPROVED',
      readAgo: 41
    })
  ]
})
const noPr = makeTestBotItem(48, {
  title: 'Write the rollout checklist',
  status: 'planned',
  lastActivityAt: now - 60 * min
})
const unavailable = makeTestBotItem(50, {
  title: 'Vendor the patched parser',
  lastActivityAt: now - 30 * min,
  links: [
    { kind: 'pr', ref: 'other/lib#12', pr: null },
    {
      kind: 'dispatch',
      ref: 'ctx_50',
      latest: null,
      title: 'Worker',
      state: 'working',
      host: 'build-server',
      startedAt: now - 30 * min,
      settledAt: null,
      report: null,
      pr: { shown: false, reason: 'server' }
    }
  ]
})

const NONE: number[] = []
const NUMBER_COLUMN: React.CSSProperties & { '--bot-item-number-chars': number } = {
  '--bot-item-number-chars': 3
}

function Rows({
  items,
  expanded = NONE
}: {
  items: BotItem[]
  expanded?: number[]
}): React.JSX.Element {
  return (
    <div
      role="list"
      className="@container flex flex-col gap-0.5 bg-sidebar p-1"
      style={NUMBER_COLUMN}
    >
      {items.map((item) => (
        <BotItemRow
          key={item.uid}
          item={item}
          stale={false}
          snoozing={{ snooze: () => {}, pick: () => {}, dialog: null }}
          unseen={false}
          selected={false}
          selecting={false}
          now={now}
          onSelect={() => {}}
          onAction={() => {}}
          expanded={expanded.includes(item.number)}
          onExpand={() => {}}
        />
      ))}
    </div>
  )
}

const all = [failing, passing, approved, noPr, unavailable]

export const collapsed = defineFixture({ width: 340, render: () => <Rows items={all} /> })

export const checksFailing = defineFixture({
  width: 340,
  render: () => <Rows items={all} expanded={[31]} />
})

export const checksPassing = defineFixture({
  width: 340,
  render: () => <Rows items={all} expanded={[40]} />
})

export const feedbackNotChecked = defineFixture({
  width: 340,
  render: () => <Rows items={all} expanded={[45]} />
})

export const noPullRequest = defineFixture({
  width: 340,
  render: () => <Rows items={all} expanded={[48]} />
})

export const unavailableStates = defineFixture({
  width: 340,
  render: () => <Rows items={all} expanded={[50]} />
})
