import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeTestStores, createStore, testState } from '../../persistence/persistence-test-harness'
import {
  runForEvent,
  type AutomationTriggerRunContext
} from '../../automations/automation-trigger-runs'
import { createAutomationRunWriter } from '../../automations/run-history/run-writer'
import type { Automation } from '../../../shared/automations/automation-definition'
import type { AutomationRunEvent } from '../../../shared/automation-event-triggers'
import { memoryBotItemsRemote } from '../../runtime/rpc/methods/orchestration/messaging/bot-recipient.test-fixture'
import { BotItemsStore } from '../bot-items-store'
import { PrFeedbackAdmission } from './pr-feedback-admission'
import { attributionScreen, reconcilePendingIntents, HOLD_MS } from './pr-feedback-attribution'
import { prFeedbackGitHub } from './pr-feedback-github'
import { postPrFeedback } from './pr-feedback-post'
import { prRouteCreateInput, prRouteKey } from './pr-feedback-routes'
import {
  HEAD,
  inlinePayload,
  issueCommentPayload,
  OLD_HEAD,
  prPayload,
  reviewPayload,
  SUBJECT
} from './__fixtures__/pr-feedback-github'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(plaintext),
    decryptString: (ciphertext: Buffer) => ciphertext.toString()
  }
}))

const BOT = 'bot-1'
const OWNER = 'owner-login'
const T0 = Date.parse('2026-11-02T10:00:00Z')
const AT = new Date(T0).toISOString()
const tick = () => new Promise<void>((resolve) => setImmediate(resolve))

/** A route automation on the real store; admission runs its events through real runForEvent, with
 *  the real items file as ledger and intent record, and GitHub answered from fixtures. */
function harness(items = BotItemsStore.open(':memory:')) {
  const store = createStore()
  const remote = memoryBotItemsRemote(items)
  const github = new Map<string, unknown>([['repos/acme/widgets/pulls/7', prPayload()]])
  const lists = new Map<string, unknown[]>()
  const read = async (path: string) => {
    const bare = path.split('?')[0]
    const list = lists.get(bare)
    if (list) {
      return [list]
    }
    if (!github.has(bare)) {
      throw new Error(`no fixture for ${bare}`)
    }
    return github.get(bare)
  }
  const clock = { now: T0 }
  const input = prRouteCreateInput({
    botId: BOT,
    chatId: 'chat-1',
    subject: SUBJECT,
    itemUids: ['i1']
  })
  const route = (key = input.creationKey): Automation =>
    store.createAutomation({
      ...input,
      creationKey: key,
      precheck: null,
      projectId: '',
      workspaceMode: 'existing',
      workspaceId: null,
      timezone: 'UTC'
    })
  let lane = Promise.resolve<unknown>(undefined)
  const ctx: AutomationTriggerRunContext = {
    store,
    runs: createAutomationRunWriter(store, null),
    wakeGateDelayMs: 0,
    inLane: (_id, operation) => {
      const next = lane.then(operation)
      lane = next.catch(() => undefined)
      return next
    },
    describeRefusal: async () => null,
    resolveTarget: () => ({ ok: false, error: 'unused' }),
    // The chat takes the prompt after an I/O turn; from then on the run's turn has it.
    dispatch: async (_automation, run) => {
      await tick()
      return store.updateAutomationRun({ runId: run.id, status: 'dispatched' })
    },
    launch: () => undefined,
    once: null
  }
  let release: () => void = () => undefined
  const paused: string[] = []
  const gh = prFeedbackGitHub(read)
  const attribution = {
    store: async () => remote,
    github: gh,
    ownerLogin: async () => OWNER,
    now: () => clock.now
  }
  const admission = (holdWait: (ms: number) => Promise<void> = tick) =>
    new PrFeedbackAdmission({
      ledger: async () => remote,
      github: gh,
      automations: () => store.listAutomations(),
      run: (id, event) => runForEvent(ctx, id, event),
      hasFoldableRun: (id, subject) =>
        store
          .listAutomationRuns(id)
          .some(
            (run) =>
              run.event?.subject === subject &&
              (run.status === 'pending' || run.status === 'dispatching')
          ),
      screen: attributionScreen({
        ...attribution,
        paused: async (_bot, subject) => paused.push(subject),
        wait: holdWait
      }),
      now: () => clock.now,
      // The settle window ends when the test says the batch has arrived.
      wait: () => new Promise<void>((resolve) => (release = resolve)),
      warn: () => undefined
    })
  const event = (
    automation: Automation,
    kind: 'review' | 'review_comment' | 'comment',
    id: number,
    extra: Partial<AutomationRunEvent> = {}
  ): AutomationRunEvent => ({
    triggerId: automation.on!.find((rule) => rule.event === kind)!.id,
    source: 'github',
    event: kind,
    key: `${kind.replace('_', '-')}:${id}`,
    subject: SUBJECT,
    occurredAt: T0,
    actorId: '2000',
    ...extra
  })
  const runs = (automation: Automation) =>
    store.listAutomationRuns(automation.id).filter((run) => run.trigger === 'event')
  const finish = (automation: Automation) => {
    for (const run of runs(automation)) {
      store.updateAutomationRun({ runId: run.id, status: 'completed' })
    }
  }
  /** Delivers and lets a settle window close, as a lone delivery's would. */
  const deliver = async (
    target: PrFeedbackAdmission,
    automationId: string,
    e: AutomationRunEvent
  ) => {
    const done = target.deliver(automationId, e)
    for (let i = 0; i < 5; i++) {
      await tick()
      release()
    }
    return await done
  }
  const outcome = (kind: 'review' | 'review_comment' | 'comment', objectId: string) =>
    items.prFeedbackOutcome({ botId: BOT, subject: SUBJECT, kind, objectId })
  return {
    remote,
    github,
    lists,
    clock,
    route,
    admission,
    event,
    runs,
    finish,
    deliver,
    outcome,
    paused,
    attribution,
    release: () => release()
  }
}
type Harness = ReturnType<typeof harness>

describe('PR feedback admission: each new object is processed exactly once', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-pr-feedback-'))
    // The store stamps automations with the clock; events must not predate them.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(T0)
  })
  afterEach(async () => {
    vi.useRealTimers()
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it('folds a review batch into one wake, wakes once more for later feedback, never for a resend', async () => {
    const h = harness()
    const admission = h.admission()
    const automation = h.route()
    h.github.set('repos/acme/widgets/pulls/7/reviews/9001', reviewPayload(9001, AT))
    for (const id of [8001, 8002, 8003]) {
      h.github.set(`repos/acme/widgets/pulls/comments/${id}`, inlinePayload(id, 9001, AT))
    }
    // A review and its three inline comments arrive together: one wake.
    const batch = [
      admission.deliver(automation.id, h.event(automation, 'review', 9001)),
      ...[8001, 8002, 8003].map((id) =>
        admission.deliver(automation.id, h.event(automation, 'review_comment', id))
      )
    ]
    await tick()
    h.release()
    await Promise.all(batch)
    expect(h.runs(automation)).toHaveLength(1)
    expect(h.runs(automation)[0].eventKeys).toHaveLength(3)

    // That wake finished; a reply in the same thread is new feedback, so exactly one fresh wake.
    h.finish(automation)
    h.github.set(
      'repos/acme/widgets/pulls/comments/8004',
      inlinePayload(8004, 9002, AT, { inReplyTo: 8001 })
    )
    await h.deliver(admission, automation.id, h.event(automation, 'review_comment', 8004))
    expect(h.runs(automation)).toHaveLength(2)

    // Redelivered by the cloud, or found again by a catch-up read with its own key shape: nothing.
    h.finish(automation)
    await admission.deliver(automation.id, h.event(automation, 'review_comment', 8004))
    await admission.deliver(
      automation.id,
      h.event(automation, 'review_comment', 8004, { key: 'review_comment:8004' })
    )
    expect(h.runs(automation)).toHaveLength(2)
  })

  it('starts a new wake for feedback that arrives after the running turn took its prompt', async () => {
    const h = harness()
    const admission = h.admission()
    const automation = h.route()
    h.github.set('repos/acme/widgets/issues/comments/7001', issueCommentPayload(7001, AT))
    h.github.set('repos/acme/widgets/issues/comments/7002', issueCommentPayload(7002, AT))
    await h.deliver(admission, automation.id, h.event(automation, 'comment', 7001))
    expect(h.runs(automation)[0].status).toBe('dispatched')
    await h.deliver(admission, automation.id, h.event(automation, 'comment', 7002))
    expect(h.runs(automation)).toHaveLength(2)
  })

  it('never re-wakes a bot on an object after its route moved to another chat', async () => {
    const h = harness()
    const admission = h.admission()
    const before = h.route()
    h.github.set('repos/acme/widgets/issues/comments/7003', issueCommentPayload(7003, AT))
    await h.deliver(admission, before.id, h.event(before, 'comment', 7003))
    const after = h.route(prRouteKey({ botId: BOT, chatId: 'chat-2', subject: SUBJECT }))
    await admission.deliver(after.id, h.event(after, 'comment', 7003))
    expect(h.runs(after)).toHaveLength(0)
  })

  it('admits feedback on an older head, marked stale', async () => {
    const h = harness()
    const automation = h.route()
    h.github.set(
      'repos/acme/widgets/pulls/comments/8100',
      inlinePayload(8100, 9100, AT, { commit: OLD_HEAD })
    )
    await h.deliver(h.admission(), automation.id, h.event(automation, 'review_comment', 8100))
    expect(h.runs(automation)[0].event?.prFeedback).toMatchObject({
      objectId: '8100',
      reviewId: '9100',
      eventCommit: OLD_HEAD,
      headNow: HEAD,
      stale: true
    })
  })
})

describe('PR feedback attribution: the agent never wakes on its own posts; its owner does', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'orca-pr-feedback-'))
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(T0)
  })
  afterEach(async () => {
    vi.useRealTimers()
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  /** The agent's reply in thread 8001, as `orca bot pr reply` posts it; `answer` runs while the
   *  GitHub write is in flight. */
  async function agentReply(h: Harness, answer: () => Promise<void> = async () => {}) {
    return await postPrFeedback(
      {
        intents: h.remote,
        write: async () => {
          await answer()
          return { id: 8201, pull_request_review_id: 9201, html_url: 'https://example.test/r8201' }
        },
        now: () => h.clock.now,
        reconcile: () => undefined
      },
      {
        botId: BOT,
        chatId: 'chat-1',
        subject: SUBJECT,
        kind: 'reply',
        inReplyTo: '8001',
        body: 'Renamed it.'
      }
    )
  }
  const postedComment = () =>
    inlinePayload(8201, 9201, AT, { login: OWNER, inReplyTo: 8001, body: 'Renamed it.' })

  it('keeps the agent’s reply and its review envelope quiet, whichever arrives first', async () => {
    const h = harness()
    const admission = h.admission()
    const automation = h.route()
    h.github.set('repos/acme/widgets/pulls/comments/8201', postedComment())
    h.github.set('repos/acme/widgets/pulls/7/reviews/9201', reviewPayload(9201, AT, OWNER))

    // The webhook beats the receipt: held while the write is in flight, then known as the agent's.
    await agentReply(h, async () => {
      await admission.deliver(automation.id, h.event(automation, 'review_comment', 8201))
      expect(h.outcome('review_comment', '8201')).toBe('held')
    })
    await vi.waitFor(() => expect(h.outcome('review_comment', '8201')).toBe('self'))
    // Its envelope arrives after the receipt.
    await h.deliver(admission, automation.id, h.event(automation, 'review', 9201))
    expect(h.outcome('review', '9201')).toBe('self')
    expect(h.runs(automation)).toHaveLength(0)
  })

  it('resolves a post whose receipt a crash lost, on restart, without waking the agent', async () => {
    const h = harness()
    const automation = h.route()
    const comment = postedComment()
    h.github.set('repos/acme/widgets/pulls/comments/8201', comment)
    // Orca dies after GitHub took the post and the webhook was held, before the receipt.
    const crashed = h.admission(() => new Promise<void>(() => undefined))
    await agentReply(h, async () => {
      await crashed.deliver(automation.id, h.event(automation, 'review_comment', 8201))
      throw new Error('quit')
    }).catch(() => undefined)
    expect(h.outcome('review_comment', '8201')).toBe('held')

    h.clock.now = T0 + HOLD_MS + 1
    h.lists.set('repos/acme/widgets/pulls/7/comments', [comment])
    h.lists.set('repos/acme/widgets/pulls/7/reviews', [])
    h.lists.set('repos/acme/widgets/issues/7/comments', [])
    await reconcilePendingIntents(h.attribution)
    await h.admission().resumeHeld(automation, { kind: 'review_comment', objectId: '8201' })
    expect(h.outcome('review_comment', '8201')).toBe('self')
    expect(h.runs(automation)).toHaveLength(0)
  })

  it('wakes the agent on its owner’s comment, and pauses owner wakes after two unattributed loops', async () => {
    const h = harness()
    const admission = h.admission()
    const automation = h.route()
    for (const id of [7301, 7302, 7303]) {
      h.github.set(`repos/acme/widgets/issues/comments/${id}`, issueCommentPayload(id, AT, OWNER))
    }
    h.github.set('repos/acme/widgets/issues/comments/7304', issueCommentPayload(7304, AT))
    const owners = (id: number) => h.event(automation, 'comment', id, { fromOwner: true })

    await h.deliver(admission, automation.id, owners(7301))
    expect(h.runs(automation)).toHaveLength(1)

    // Two more owner-account comments right after each wake, with no post Orca attributed: the
    // first still wakes, the second pauses owner wakes on this PR and says so.
    h.finish(automation)
    h.clock.now += 60_000
    await h.deliver(admission, automation.id, owners(7302))
    h.finish(automation)
    h.clock.now += 60_000
    await h.deliver(admission, automation.id, owners(7303))
    expect(h.runs(automation)).toHaveLength(2)
    expect(h.outcome('comment', '7303')).toBe('paused')
    expect(h.paused).toEqual([SUBJECT])

    // Anyone else still wakes it.
    h.finish(automation)
    await h.deliver(admission, automation.id, h.event(automation, 'comment', 7304))
    expect(h.runs(automation)).toHaveLength(3)
  })
})
