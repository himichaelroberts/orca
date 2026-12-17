import { afterEach, describe, expect, it } from 'vitest'
import type { BotItemLinkView, BotItemPullRequest } from '../../shared/bots/bot-items'
import { testOrcaSessionId } from '../../shared/agent-session/identity/orca-session-address-test-fixture'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { readBotItemTimeline, type BotItemTimelineStore } from './bot-item-timeline-read'
import type { BotItemBotActor } from './bot-items-input'
import { BotItemsStore } from './bot-items-store'

const HOME: BotItemBotActor = { kind: 'bot', botId: 'bot', chatId: 'home' }
const CREATOR = testOrcaSessionId('engineer')

/** The store as the main side calls it. */
function remote(store: BotItemsStore): BotItemTimelineStore {
  return {
    recordWorkerRuns: async (runs) => store.recordWorkerRuns(runs),
    timeline: async (uid) => store.timeline(uid),
    recordChatNames: async (names) => store.recordChatNames(names),
    chatNames: async (ids) => store.chatNames(ids),
    closeLostBotTurns: async (turns) => store.closeLostBotTurns(turns)
  }
}

const shownPr = (ref: string, state: 'open' | 'merged'): BotItemPullRequest => ({
  shown: true,
  ref,
  number: 1,
  url: `https://github.com/${ref.replace('#', '/pull/')}`,
  state,
  checks: null,
  review: null,
  checkedAt: null
})

const dispatchLink = (ref: string, pr: BotItemPullRequest | null): BotItemLinkView => ({
  kind: 'dispatch',
  ref,
  latest: null,
  title: null,
  state: 'completed',
  host: null,
  startedAt: null,
  settledAt: null,
  report: null,
  pr
})

describe('readBotItemTimeline', () => {
  const opened: { store: BotItemsStore; db: OrchestrationDb }[] = []
  afterEach(() =>
    opened.splice(0).forEach(({ store, db }) => {
      store.dispose()
      db.close()
    })
  )

  function setUp() {
    const store = BotItemsStore.open(':memory:')
    const db = new OrchestrationDb(':memory:')
    opened.push({ store, db })
    const { uid } = store.add(
      {
        ownerBotId: 'bot',
        chatId: 'home',
        source: { kind: 'home', title: null },
        title: 'Ship it',
        status: 'working',
        links: []
      },
      HOME,
      1_000
    )
    const task = db.createTask({ runId: 'run_legacy_local', spec: 'build it' })
    const live = db.createDispatchContext({
      taskId: task.id,
      assigneeHandle: 'term_live',
      creator: { kind: 'session', orcaSessionId: CREATOR },
      maxDepth: Number.MAX_SAFE_INTEGER
    }).id
    store.linkStartedWorker(uid, live, { botId: 'bot', chatId: 'side' }, 2_000)
    // A worker whose Run orchestration already cleaned up, kept before runs kept their chat.
    store.linkStartedWorker(uid, 'ctx_gone', { botId: 'bot', chatId: 'side' }, 2_500)
    store.recordWorkerRuns([
      { itemUid: uid, ref: 'ctx_gone', dispatchId: 'ctx_gone', startedAt: 2_500, settledAt: 3_000 }
    ])
    store.link(uid, [{ kind: 'pr', ref: 'o/r#2' }], HOME, {}, 4_000)
    store.ownerComment(uid, 'Looks good', { kind: 'owner' }, [], 5_000)
    store.recordChatNames([{ chatId: 'side', title: 'Orca Engineer', home: false }])
    const links: BotItemLinkView[] = [
      dispatchLink(live, shownPr('o/r#1', 'merged')),
      dispatchLink('ctx_gone', null),
      { kind: 'pr', ref: 'o/r#2', pr: shownPr('o/r#2', 'open') }
    ]
    const read = (teammate: boolean) =>
      readBotItemTimeline(
        {
          store: remote(store),
          views: async () => [{ links }],
          db,
          runningTurn: async () => null,
          chatLabel: (chatId) => (chatId === 'home' ? { title: null, home: true } : null),
          prEndedAt: (url) => (url.endsWith('/pull/1') ? 9_000 : null),
          teammate
        },
        store.get(uid)!
      )
    return { live, read }
  }

  it('puts each worker under the chat that started it, names gone chats as kept, and spans PRs', async () => {
    const { live, read } = setUp()
    const timeline = (await read(false))!
    const chats = new Map(timeline.workers.map((worker) => [worker.dispatchId, worker.chatId]))
    // With no session records to walk here, the creator session is its own root.
    expect(chats.get(live)).toBe(CREATOR)
    // No chat was kept with the run: the bot chat that linked it started it.
    expect(chats.get('ctx_gone')).toBe('side')
    expect(timeline.chats).toEqual(
      expect.arrayContaining([
        { id: 'side', title: 'Orca Engineer', gone: true },
        { id: CREATOR, title: null, gone: true }
      ])
    )
    expect(timeline.ownerActs).toEqual([{ at: 5_000, kind: 'commented' }])
    const prs = new Map(timeline.pullRequests!.map((pr) => [pr.ref, pr]))
    expect(prs.get('o/r#2')).toEqual({ ref: 'o/r#2', from: 4_000, to: null })
    expect(prs.get('o/r#1')).toMatchObject({ to: 9_000 })
  })

  it('sends a teammate neither the owner’s chat names nor the owner’s own writes', async () => {
    const { read } = setUp()
    const timeline = (await read(true))!
    expect(timeline.chats).toBeUndefined()
    expect(timeline.ownerActs).toBeUndefined()
    expect(timeline.workers.length).toBe(2)
  })
})
