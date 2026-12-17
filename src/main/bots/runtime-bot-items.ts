// The runtime's items host, wired to its stores, chat records and bots.
import type { Bot } from '../../shared/bot-types'
import type { BotChangeScope } from '../../shared/bots/bot-change-scope'
import { isOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address'
import { allLinks } from '../external-conversations/external-conversation-links'
import type { RuntimeStore } from '../runtime/construction/runtime-store-contract'
import { createCanonicalOrcaSessionResolver } from '../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id'
import { readAgentSessionRecordStore } from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { BotItemsHost, type BotItemsHostDeps } from './bot-items-runtime'
import { botItemPrEndedAt, type BotItemGitHubCache } from './bot-items-link-join'
import { BotItemNumbers } from './bot-item-numbers'
import {
  disposePrRefreshPool,
  fetchLiveBotItemPrState,
  type LivePrCheckResult
} from './bot-item-close-guard'
import { botItemsStoreFile } from './bot-items-input'
import { access } from 'node:fs/promises'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import type { BotWorkRuntime } from './bot-work-runtime'
import type { BotsDbWorkerClient } from './db-worker/bots-db-worker-client'

/** The runtime's items host, reading its store, records and bots per call. */
export function runtimeBotItems(runtime: {
  /** The runtime's bots DB worker, which runs the items store's SQL. */
  db: BotsDbWorkerClient
  workRuntime: BotWorkRuntime
  bots: () => readonly Bot[]
  store: () => RuntimeStore | null
  notify: (scope: BotChangeScope) => void
  sendMail: BotItemsHostDeps['sendMail']
}): BotItemsHost & {
  numbers: BotItemNumbers
  refreshPrState: (ref: string, signal?: AbortSignal) => Promise<LivePrCheckResult | null>
  chatLabel: (ownerBotId: string, chatId: string) => { title: string | null; home: boolean } | null
  prEndedAt: (url: string) => number | null
} {
  const rootOf = (sessionId: string) => {
    const records = readAgentSessionRecordStore()
    return records && isOrcaSessionId(sessionId)
      ? createCanonicalOrcaSessionResolver(records)(sessionId)
      : sessionId
  }
  const githubCache: BotItemGitHubCache = () =>
    runtime.store()?.getGitHubCache() ?? { pr: {}, issue: {} }
  const chatTitle = (chatId: string) =>
    readAgentSessionRecordStore()?.getRecord(chatId)?.conversationName ?? null
  const chatExists = (chatId: string) => {
    const records = readAgentSessionRecordStore()
    return !records || Boolean(records.getRecord(chatId))
  }
  const host = new BotItemsHost({
    workRuntime: runtime.workRuntime,
    db: runtime.db,
    bots: runtime.bots,
    githubCache,
    automations: () => runtime.store()?.listAutomations?.() ?? [],
    chatTitle,
    chatExists,
    chatRoot: rootOf,
    threadChats: () => {
      const store = runtime.store()
      return store
        ? [...allLinks(store)].map(({ link }) => ({
            sessionId: link.sessionId,
            title: link.title ?? null
          }))
        : []
    },
    automationRunChats: () =>
      (runtime.store()?.listAutomationRuns?.() ?? []).flatMap((run) =>
        run.chatSessionId ? [run.chatSessionId] : []
      ),
    notify: runtime.notify,
    sendMail: runtime.sendMail
  })
  // Which item numbers an agent's link may name; a profile without an items file has none.
  const numbers = new BotItemNumbers(async () => {
    const opened = await access(botItemsStoreFile(getProfileUserDataPath())).then(
      () => true,
      () => false
    )
    return opened ? await host.store(false).newestNumber() : 0
  })
  const refreshPrState = (ref: string, signal?: AbortSignal) =>
    fetchLiveBotItemPrState(ref, runtime.store(), Date.now, signal)
  const disposeHost = host.dispose.bind(host)
  host.dispose = () => {
    disposePrRefreshPool(refreshPrState)
    disposeHost()
  }
  /** A chat that ran for an owner bot's item, as Stats names it; null once it is deleted. */
  const chatLabel = (ownerBotId: string, chatId: string) => {
    const home = runtime.bots().find((bot) => bot.id === ownerBotId)?.chatSessionId
    return chatExists(chatId)
      ? { title: chatTitle(chatId), home: Boolean(home && rootOf(home) === chatId) }
      : null
  }
  const prEndedAt = (url: string) => botItemPrEndedAt(githubCache, url)
  return Object.assign(host, { numbers, refreshPrState, chatLabel, prEndedAt })
}
