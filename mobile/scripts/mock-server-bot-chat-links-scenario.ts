import { structuredAgentSessionTabId } from '../../src/shared/agent-session/view/structured-agent-session-projection'
import { AGENT_SESSION_SUBSCRIBE_INSTALLS_HOST_RUNTIME_CAPABILITY } from '../../src/shared/agent-session/capabilities/agent-session-runtime-capabilities'
import { BOTS_MOBILE_RUNTIME_CAPABILITY } from '../../src/shared/bot-runtime-capabilities'
import { folderWorkspaceKey } from '../../src/shared/workspace/identity/workspace-scope'
import {
  RUNTIME_PROTOCOL_VERSION,
  MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION
} from '../../src/shared/remote-runtime/protocol/protocol-version'
import type { RuntimeMobileSessionTabsResult } from '../../src/shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RpcRequest, RpcResponse } from './mock-server-rpc-handlers'

type Respond = (response: RpcResponse) => void
type Success = (id: string, result: unknown, streaming?: boolean) => RpcResponse
type Failure = (id: string, code: string, message: string) => RpcResponse

const FOLDER_ID = 'folder-ola'
export const MOCK_BOT_CHAT_LINKS_WORKTREE_ID = folderWorkspaceKey(FOLDER_ID)
const HOME_SESSION = '6f1c2a40-1d8e-4c3b-9a51-1b2f0e7a9c01'
const SIDE_SESSION = '6f1c2a40-1d8e-4c3b-9a51-1b2f0e7a9c02'
// A chat the host no longer has: its link must say so.
const GONE_CHAT = '6f1c2a40-1d8e-4c3b-9a51-1b2f0e7a9c03'

const BOT = {
  id: 'bot-ola',
  name: 'Ola',
  folder: 'ola',
  folderWorkspaceId: FOLDER_ID,
  avatar: null,
  paused: false,
  agent: 'claude',
  permissionMode: 'ask',
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: HOME_SESSION,
  hostId: 'local',
  createdAt: 1,
  updatedAt: 1
}

type MockChat = { sessionId: string; title: string; text: string }

const CHATS: MockChat[] = [
  {
    sessionId: HOME_SESSION,
    title: 'Home',
    text: [
      'Here are the side chats:',
      '',
      `- [iOS Engineer](chat:${SIDE_SESSION})`,
      `- [Old chat](chat:${GONE_CHAT})`,
      '- [Back to Home Chat](chat:home)'
    ].join('\n')
  },
  {
    sessionId: SIDE_SESSION,
    title: 'iOS Engineer',
    text: 'Side chat ready. [Back to Home Chat](chat:home)'
  }
]

const tabId = (chat: MockChat): string => structuredAgentSessionTabId(chat.sessionId)

let activeSession = HOME_SESSION
// The side chat starts closed: opening its link gives its tab back, as the host's bots.chats.open does.
let openSessions = new Set([HOME_SESSION])
let tabsVersion = 1
let tabsStream: { id: string; respond: Respond } | null = null

export function resetMockBotChatLinks(): void {
  activeSession = HOME_SESSION
  openSessions = new Set([HOME_SESSION])
  tabsVersion = 1
  tabsStream = null
}

function tabsResult(version: number): RuntimeMobileSessionTabsResult {
  const active = CHATS.find((chat) => chat.sessionId === activeSession) ?? CHATS[0]!
  const tabs = CHATS.filter((chat) => openSessions.has(chat.sessionId)).map((chat) => ({
    type: 'agent-session' as const,
    id: tabId(chat),
    title: chat.title,
    sessionId: chat.sessionId,
    agent: 'claude' as const,
    isActive: chat === active
  }))
  return {
    worktree: MOCK_BOT_CHAT_LINKS_WORKTREE_ID,
    publicationEpoch: 'mock-bot-chat-links',
    snapshotVersion: version,
    activeGroupId: 'group-1',
    activeTabId: tabId(active),
    activeTabType: 'agent-session',
    tabGroups: [{ id: 'group-1', activeTabId: tabId(active), tabOrder: tabs.map((t) => t.id) }],
    tabs
  }
}

function transcriptSnapshot(sessionId: string) {
  const chat = CHATS.find((candidate) => candidate.sessionId === sessionId)
  const epoch = `epoch-${sessionId}`
  const items = chat
    ? [
        {
          itemId: `${sessionId}-1`,
          revision: 1,
          sequence: 1,
          observedAt: 1_700_000_000_000,
          body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: chat.text }] }
        }
      ]
    : []
  const cursor = { epoch, sequence: 1 }
  return {
    type: 'snapshot',
    sessionId,
    fence: 1,
    page: {
      sessionId,
      epoch,
      fence: 1,
      direction: 'latest',
      items,
      removedItemIds: [],
      submissions: [],
      window: { oldest: cursor, newest: cursor, nextCursor: cursor },
      liveCursor: cursor,
      hasOlder: false
    }
  }
}

// Opt-in: a bot's Home whose chats hold `chat:` links, for opening one chat from another on the phone.
export function handleMockBotChatLinksRequest(
  request: RpcRequest,
  respond: Respond,
  success: Success,
  failure: Failure,
  enabled?: boolean
): boolean {
  if (!enabled) {
    return false
  }
  const params = request.params ?? {}
  switch (request.method) {
    case 'status.get':
      respond(
        success(request.id, {
          runtimeId: 'mock-runtime',
          protocolVersion: RUNTIME_PROTOCOL_VERSION,
          minCompatibleMobileVersion: MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION,
          capabilities: [
            'aiVault.v1',
            BOTS_MOBILE_RUNTIME_CAPABILITY,
            AGENT_SESSION_SUBSCRIBE_INSTALLS_HOST_RUNTIME_CAPABILITY
          ],
          graphStatus: 'ready',
          windowCount: 1,
          tabCount: CHATS.length,
          terminalCount: 0
        })
      )
      return true
    case 'folderWorkspace.list':
      respond(
        success(request.id, {
          folderWorkspaces: [
            { id: FOLDER_ID, name: 'ola', path: '/tmp/orca-mobile-repro/ola', createdAt: 1 }
          ]
        })
      )
      return true
    case 'bots.list':
      respond(
        success(request.id, { bots: [BOT], botsEnabled: true, hideBotCreatedWorkspaces: false })
      )
      return true
    case 'session.tabs.list':
      respond(success(request.id, tabsResult(tabsVersion)))
      return true
    case 'session.tabs.subscribe':
      tabsStream = { id: request.id, respond }
      respond(success(request.id, { type: 'snapshot', ...tabsResult(tabsVersion) }, true))
      return true
    case 'session.tabs.unsubscribe':
      respond(success(request.id, { unsubscribed: true }))
      return true
    case 'session.tabs.activate': {
      const chat = CHATS.find((candidate) => tabId(candidate) === params.tabId)
      if (chat) {
        activeSession = chat.sessionId
      }
      respond(success(request.id, { activated: true }))
      return true
    }
    case 'agentSession.subscribe':
      respond(success(request.id, transcriptSnapshot(String(params.sessionId)), true))
      return true
    case 'bots.chats.open': {
      const chatId = String(params.chatId)
      const chat = CHATS.find((candidate) => candidate.sessionId === chatId)
      if (!chat) {
        respond(failure(request.id, 'invalid_argument', `Ola has no chat ${chatId}.`))
        return true
      }
      if (!openSessions.has(chat.sessionId)) {
        openSessions.add(chat.sessionId)
        tabsVersion += 1
        tabsStream?.respond(
          success(tabsStream.id, { type: 'updated', ...tabsResult(tabsVersion) }, true)
        )
      }
      respond(success(request.id, { sessionId: chat.sessionId }))
      return true
    }
    default:
      return false
  }
}
