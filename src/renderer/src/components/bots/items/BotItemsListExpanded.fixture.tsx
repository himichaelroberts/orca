import { useRef } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItemLinkView } from '../../../../../shared/bots/bot-items'
import { makeTestBotItem } from '../../../../../shared/bots/bot-item.test-fixture'
import { groupBotItems } from '../../../../../shared/bots/bot-item-groups'
import { BotItemsList } from './BotItemsList'

const now = Date.now()
const min = 60_000

const bot: Bot = {
  id: 'fixture-bot',
  name: 'Sentinel',
  hostId: 'local',
  folder: 'sentinel',
  folderWorkspaceId: 'w1',
  agent: 'codex',
  avatar: null,
  paused: false,
  permissionMode: 'ask',
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  chatSessionId: null,
  linear: null,
  github: null,
  createdAt: 1,
  updatedAt: 1
}

function prLink(number: number, checks: string): BotItemLinkView {
  return {
    kind: 'pr',
    ref: `acme/api#${number}`,
    pr: {
      shown: true,
      ref: `acme/api#${number}`,
      number,
      url: `https://github.com/acme/api/pull/${number}`,
      state: 'open',
      checks,
      review: null,
      title: `Change ${number}`,
      checkedAt: now - 2 * min
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function disclosureOf(frame: HTMLElement, number: number): HTMLButtonElement {
  const row = frame.querySelector(`[data-bot-item="${number}"]`)
  const button = row?.querySelector<HTMLButtonElement>(
    'button[aria-controls], button[aria-expanded]'
  )
  if (!button) {
    throw new Error(`no disclosure on #${number}`)
  }
  return button
}

const few = [
  makeTestBotItem(31, {
    title: 'Fix token refresh race',
    lastActivityAt: now - 4 * min,
    links: [prLink(812, 'failure')]
  }),
  makeTestBotItem(40, { title: 'Bump the router', lastActivityAt: now - 9 * min }),
  makeTestBotItem(45, { title: 'Retry on 502', lastActivityAt: now - 20 * min })
]

// Through the real list: the arrow opens the panel, and the row's age stays (no menu is held open).
export const listDisclosure = defineFixture({
  width: 340,
  render: () => (
    <div className="@container bg-sidebar p-1">
      <BotItemsList
        bot={bot}
        groups={groupBotItems(few, null, now, 'e10')}
        seenEventId="e10"
        closedTotal={0}
        onMoreClosed={null}
        staleDays={null}
        now={now}
        onOpen={() => {}}
      />
    </div>
  ),
  interact: async (frame) => {
    disclosureOf(frame, 31).click()
    await sleep(100)
    const row = frame.querySelector('[data-bot-item="31"]')!
    if (!row.querySelector('[role="region"]')) {
      throw new Error('panel did not open')
    }
    const age = [...row.querySelectorAll('span')].find((span) => span.textContent === '4m')
    if (!age || getComputedStyle(age.parentElement!).visibility === 'hidden') {
      throw new Error("the disclosure hid the row's age")
    }
  }
})

const many = Array.from({ length: 120 }, (_, index) =>
  makeTestBotItem(500 - index, {
    title: `Long-running task ${500 - index}`,
    lastActivityAt: now - (index + 1) * min,
    links: [prLink(1000 + index, index % 2 ? 'success' : 'failure')]
  })
)

function LongList(): React.JSX.Element {
  const scroller = useRef<HTMLDivElement | null>(null)
  return (
    <div
      ref={scroller}
      data-bot-items-scroller=""
      data-fixture-scroller=""
      className="@container scrollbar-sleek h-[420px] overflow-auto bg-sidebar p-1"
    >
      <BotItemsList
        bot={bot}
        groups={groupBotItems(many, null, now, 'e10')}
        seenEventId="e10"
        closedTotal={0}
        onMoreClosed={null}
        staleDays={null}
        now={now}
        // Shows every row of the group, so it windows.
        focusUid={many.at(-1)!.uid}
        scroller={scroller}
        onOpen={() => {}}
      />
    </div>
  )
}

// A windowed group (120 rows) with row 60 expanded: the rows below sit under its panel, and scrolling
// away and back keeps it drawn and open.
export const windowedExpanded = defineFixture({
  width: 340,
  render: () => <LongList />,
  interact: async (frame) => {
    const scroller = frame.querySelector<HTMLElement>('[data-fixture-scroller]')!
    const slotOf = (number: number) =>
      frame
        .querySelector<HTMLElement>(`[data-bot-item="${number}"]`)
        ?.closest<HTMLElement>('[data-bot-item-row]') ?? null
    await sleep(100)
    if (!frame.querySelector('[role="grid"]')) {
      throw new Error('the group is not windowed')
    }
    scroller.scrollTop = 59 * 30
    await sleep(150)
    disclosureOf(frame, 441).click()
    await sleep(150)
    scroller.scrollTop = 0
    await sleep(150)
    scroller.scrollTop = 100 * 30
    await sleep(150)
    if (!slotOf(441)?.querySelector('[role="region"]')) {
      throw new Error('the expanded row was let go while out of view')
    }
    scroller.scrollTop = 0
    await sleep(150)
    const target = slotOf(441)!
    scroller.scrollTop =
      target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 60
    await sleep(150)
    const open = slotOf(441)!.getBoundingClientRect()
    const below = slotOf(440)?.getBoundingClientRect()
    if (!below || below.top < open.bottom - 1) {
      throw new Error(`row below overlaps the panel: ${below?.top} < ${open.bottom}`)
    }
  }
})
