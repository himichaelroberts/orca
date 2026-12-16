import { defineFixture } from '../../component-fixtures/component-fixture'
import {
  BotPanelFrame,
  botPanelPage,
  fixtureChat,
  fixtureCos,
  stubBotPanel
} from '../../component-fixtures/fixture-bot-panel'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import type { BotActivity } from '../../../../shared/bots/bot-activity-model'

const now = Date.now()
const min = 60_000
const bot = { ...fixtureCos, name: 'Bot builder' }
const chat = fixtureChat

// Home, a replying chat, one waiting on the owner and a terminal run stay unpicked by Select all.
const CHATS = [
  chat('home', 'Home Chat', { origin: 'home', tab: true, lastActiveAt: now - 4 * min }),
  chat('draft', 'Draft the release notes', { live: 'replying', lastActiveAt: now }),
  chat('slack', 'Why the designer bot didn’t reply', {
    origin: 'slack',
    originLabel: '#design',
    live: 'needs-you',
    lastActiveAt: now - min
  }),
  chat('run:r1', 'Triage new issues', {
    origin: 'automation',
    lastActiveAt: now - 6 * min,
    run: { automationId: 'a1', runId: 'r1' }
  }),
  chat('plan', 'Plan the next cut', {
    lastActiveAt: now - 3 * 60 * min,
    preview: 'Three fixes are queued.'
  }),
  chat('review', 'Review the retry backoff', {
    origin: 'github',
    originLabel: 'example/repo#12',
    lastActiveAt: now - 5 * 60 * min,
    preview: 'Approved with one nit.'
  }),
  chat('old', 'Is the relay down?', {
    closed: true,
    closedAt: now - 7 * 86_400_000,
    lastActiveAt: now - 7 * 86_400_000,
    preview: 'No, a cell restarted.'
  })
]

const ACTIVITY: BotActivity = {
  workers: [],
  inProgress: [],
  completed: [],
  automations: [],
  waits: [],
  upNext: { state: { running: false, seenAt: 1 }, items: [] }
}

const store = { ...botPanelPage(true, 'working'), rightSidebarTab: 'bot-chats' as const }
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const selectAll = async (frame: HTMLElement): Promise<void> => {
  await wait(300)
  frame.querySelector<HTMLButtonElement>('button[aria-label="Select chats"]')?.click()
  await wait(100)
  frame.querySelector<HTMLButtonElement>('button[aria-label="Select all"]')?.click()
  await wait(100)
}

const Frame = () => (
  <ConfirmationDialogProvider>
    <BotPanelFrame />
  </ConfirmationDialogProvider>
)

/** Select mode after Select all. */
export const selectMode = defineFixture({
  width: 350,
  store,
  setup: stubBotPanel(ACTIVITY, bot, CHATS),
  render: () => <Frame />,
  interact: selectAll
})

/** The bulk delete's confirm, naming the count and that it is permanent. */
export const selectConfirm = defineFixture({
  width: 350,
  store,
  setup: stubBotPanel(ACTIVITY, bot, CHATS),
  render: () => <Frame />,
  interact: async (frame) => {
    await selectAll(frame)
    const remove = [...frame.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Delete'
    )
    remove?.click()
    await wait(300)
  }
})
