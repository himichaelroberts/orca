import React from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { AppRail } from './AppRail'
import { usePluginPanelsStore } from '@/store/plugins/catalog/plugin-contribution-catalog'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import type { AgentStatusEntry } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { Bot } from '../../../../shared/bot-types'
import { mascotAvatar, type BotMascotId } from '../../../../shared/bot-avatar'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { chatPaneKey } from '../../../../shared/agent-session/view/structured-agent-session-projection'

// Tall enough for every page plus "…"; the short one folds into More.
const TALL_PX = 420
const SHORT_PX = 200

function RailFrame({ height }: { height: number }): React.JSX.Element {
  return (
    <div className="flex bg-background" style={{ height }}>
      <AppRail listVisible />
      <div className="w-[220px] bg-worktree-sidebar" />
    </div>
  )
}

// The web bridge has no runtime here; echo writes back so toggles land in the store as they do in the app.
function echoSettingsWrites(overrides: Partial<GlobalSettings> = {}): void {
  useAppStore.setState((state) =>
    state.settings
      ? { settings: { ...state.settings, experimentalAppRail: true, ...overrides } }
      : {}
  )
  window.api.settings.set = async (updates) => {
    const current = useAppStore.getState().settings
    if (!current) {
      throw new Error('The fixture store has no settings to update.')
    }
    return { ...current, ...updates }
  }
}

function click(selector: string): void {
  const element = document.querySelector<HTMLElement>(selector)
  element?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  element?.click()
}

const openCustomize = (): void => click('[data-app-rail-item="customize"]')

export const tall = defineFixture({
  width: 300,
  setup: () => echoSettingsWrites(),
  render: () => <RailFrame height={TALL_PX} />
})

export const customizeOpen = defineFixture({
  width: 300,
  setup: () => echoSettingsWrites(),
  render: () => <RailFrame height={TALL_PX} />,
  interact: openCustomize
})

export const skillsOn = defineFixture({
  width: 300,
  setup: () => echoSettingsWrites({ showSkillsButton: true }),
  render: () => <RailFrame height={TALL_PX} />,
  interact: openCustomize
})

export const shortFolded = defineFixture({
  width: 300,
  setup: () => echoSettingsWrites(),
  render: () => <RailFrame height={SHORT_PX} />
})

export const shortMoreOpen = defineFixture({
  width: 420,
  setup: () => echoSettingsWrites(),
  render: () => <RailFrame height={SHORT_PX} />,
  interact: async () => {
    click('[data-app-rail-item="more"]')
    await new Promise((resolve) => setTimeout(resolve, 50))
    const sub = Array.from(
      document.querySelectorAll<HTMLElement>('[data-slot="dropdown-menu-sub-trigger"]')
    ).find((element) => element.textContent?.includes('Customize'))
    sub?.focus()
    sub?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  }
})

// Reveal current sits above the account button only while the Workspaces list is in front.
export const otherPageNoReveal = defineFixture({
  width: 300,
  setup: () => {
    echoSettingsWrites()
    useAppStore.setState({ activeView: 'tasks' })
  },
  render: () => <RailFrame height={TALL_PX} />
})

// Signed in, so the bottom button is the account avatar that Reveal current sits above.
const SIGNED_IN_STORE = {
  orcaProfileAuthStatus: {
    activeProfileId: 'fixture',
    configured: true,
    state: 'connected',
    persistence: 'encrypted',
    cloud: {
      cloudProfileId: 'c1',
      userId: 'u1',
      email: 'alex@example.com',
      displayName: 'Alex Chen',
      linkedAt: 1
    }
  }
} as const

export const tallSignedIn = defineFixture({
  width: 300,
  store: SIGNED_IN_STORE,
  setup: () => echoSettingsWrites(),
  render: () => <RailFrame height={TALL_PX} />
})

export const shortFoldedSignedIn = defineFixture({
  width: 300,
  store: SIGNED_IN_STORE,
  setup: () => echoSettingsWrites(),
  render: () => <RailFrame height={SHORT_PX} />
})

// Five bots: one needs you (2 items) and one working.
function railBot(id: string, name: string, mascot: BotMascotId): Bot {
  return {
    id,
    name,
    hostId: 'local',
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent: 'claude',
    avatar: mascotAvatar(mascot),
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `chat-${id}`,
    createdAt: 1,
    updatedAt: 1
  }
}
const RAIL_BOTS = [
  railBot('harbor', 'Harbor', 'H1'),
  railBot('pilot', 'Pilot', 'K2'),
  railBot('scout', 'Scout', 'B1'),
  railBot('ledger', 'Ledger', 'F1'),
  railBot('quill', 'Quill', 'J1')
]
function railBotStatus(owner: Bot, state: AgentStatusEntry['state']): AgentStatusEntry {
  return {
    paneKey: chatPaneKey(`chat-${owner.id}`),
    worktreeId: folderWorkspaceKey(owner.folderWorkspaceId),
    agentType: 'claude',
    prompt: '',
    state,
    updatedAt: Date.now(),
    stateStartedAt: Date.now(),
    stateHistory: []
  }
}
const RAIL_BOT_CHATS = {
  chats: [
    {
      chatId: 'chat-harbor',
      title: 'Home',
      origin: 'home',
      live: 'replying',
      running: [],
      runningTotal: 1
    },
    {
      chatId: 'c2',
      title: 'API Engineer',
      origin: 'side',
      live: 'idle',
      running: [],
      runningTotal: 3
    },
    {
      chatId: 'c3',
      title: 'Designer',
      origin: 'side',
      live: 'needs-you',
      running: [],
      runningTotal: 0
    },
    {
      chatId: 'c4',
      title: 'iOS Engineer',
      origin: 'side',
      live: 'idle',
      running: [],
      runningTotal: 0
    }
  ].map((chat) => ({
    ...chat,
    lastActiveAt: 1,
    unread: false,
    closed: false,
    tab: true,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0
  })),
  workspaceChats: {}
}
const RAIL_BOTS_STORE = {
  folderWorkspaces: RAIL_BOTS.map((owner) =>
    makeFolderWorkspace({
      id: owner.folderWorkspaceId,
      projectGroupId: 'bots',
      name: owner.name,
      folderPath: `/home/me/.orca/bots/${owner.folder}`
    })
  ),
  agentStatusByPaneKey: acceptedAgentStatuses(
    [railBotStatus(RAIL_BOTS[0]!, 'waiting'), railBotStatus(RAIL_BOTS[1]!, 'working')].map(
      (entry) => [entry.paneKey, entry]
    )
  )
}
async function waitFor(selector: string): Promise<HTMLElement | null> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const element = document.querySelector<HTMLElement>(selector)
    if (element) {
      return element
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return null
}

const HARBOR = '[data-app-rail-item="bot:local/harbor"]'

function railBotsFixture(
  height: number,
  interact?: () => Promise<void>,
  chatTree: typeof RAIL_BOT_CHATS = RAIL_BOT_CHATS
) {
  return defineFixture({
    width: 360,
    store: RAIL_BOTS_STORE,
    setup: () => {
      // Every page shown, so a short rail has destinations to keep while bots fold.
      echoSettingsWrites({
        experimentalActivityCenter: true,
        showArtifactsButton: true,
        showSkillsButton: true,
        showMobileButton: true
      })
      stubBots(RAIL_BOTS, undefined, { results: { 'bots.chatTree': chatTree } })
      // Harbor's host counted two Needs you items.
      publishBots(RAIL_BOTS, {
        threadReplies: false,
        webhooks: undefined,
        needsYou: { harbor: 2 },
        needsYouAt: Date.now()
      })
    },
    render: () => <RailFrame height={height} />,
    interact: async () => {
      await waitFor(HARBOR)
      await interact?.()
    }
  })
}

// The rail's toolbar under a 900 px and a 700 px tall window (titlebar and status bar taken off).
export const botsAt900 = railBotsFixture(836)
export const botsAt700 = railBotsFixture(636)
export const botsAt700MoreOpen = railBotsFixture(636, async () => {
  click('[data-app-rail-item="more"]')
  await waitFor('[data-app-rail-more-bot]')
})
async function openHarborCard(): Promise<void> {
  const avatar = await waitFor(HARBOR)
  avatar?.focus()
  avatar?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
  await waitFor('[data-app-rail-bot-card] [role="menuitem"]')
}
export const botsCardOpen = railBotsFixture(836, openHarborCard)
// Thirty open chats: the card scrolls instead of running off the window.
export const botsCardManyChats = railBotsFixture(836, openHarborCard, {
  ...RAIL_BOT_CHATS,
  chats: Array.from({ length: 30 }, (_, index) => ({
    ...RAIL_BOT_CHATS.chats[1]!,
    chatId: `side-${index}`,
    title: `Side chat ${index + 1}`,
    runningTotal: index % 4 === 0 ? 1 : 0
  }))
})

const BOARD_TAB = 'plugin:samples.board/main' as const

// A plugin panel that asked for a rail button, with the right sidebar showing it (the button reads as pressed).
function seedRailPlugin(): void {
  echoSettingsWrites({ pluginSystemEnabled: true })
  usePluginPanelsStore.getState().setPlugins([
    {
      pluginKey: 'samples.board',
      consentFingerprint: 'fixture',
      name: 'Board',
      version: '1.0.0',
      publisher: 'samples',
      status: 'running',
      needsReconsent: false,
      isDev: false,
      official: false,
      bundled: false,
      capabilities: [],
      panels: [
        {
          id: 'main',
          title: 'Board',
          icon: 'gauge',
          tabKey: BOARD_TAB,
          rail: { title: 'Board' }
        }
      ],
      commands: [],
      hasWorker: false,
      restarts: 0
    }
  ])
  useAppStore.setState({ rightSidebarOpen: true, rightSidebarTab: BOARD_TAB })
}

export const pluginPanelShown = defineFixture({
  width: 300,
  setup: seedRailPlugin,
  render: () => <RailFrame height={TALL_PX} />
})

export const pluginPanelFolded = defineFixture({
  width: 420,
  setup: seedRailPlugin,
  render: () => <RailFrame height={SHORT_PX} />,
  interact: () => click('[data-app-rail-item="more"]')
})
