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
import { BotItemsStore } from '../bot-items-store'
import {
  ownerAccountIsSelf,
  PrFeedbackAdmission,
  type PrFeedbackLedger
} from './pr-feedback-admission'
import { prFeedbackGitHub } from './pr-feedback-github'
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
const T0 = Date.parse('2026-11-02T10:00:00Z')
const AT = new Date(T0).toISOString()
const OWNER = 'owner-login'

function ledgerOf(items: BotItemsStore): PrFeedbackLedger {
  return {
    prFeedbackAdmit: async (input) => items.prFeedbackAdmit(input),
    prFeedbackReadUntil: async (botId, subject) => items.prFeedbackReadUntil(botId, subject),
    prFeedbackMarkRead: async (botId, subject, until) =>
      items.prFeedbackMarkRead(botId, subject, until),
    prFeedbackForget: async (key) => items.prFeedbackForget(key)
  }
}

/** A route automation on the real store, and admission running events through real runForEvent. */
function harness(chatId = 'chat-1') {
  const store = createStore()
  const items = BotItemsStore.open(':memory:')
  const github = new Map<string, unknown>([[`repos/acme/widgets/pulls/7`, prPayload()]])
  const input = prRouteCreateInput({ botId: BOT, chatId, subject: SUBJECT, itemUids: ['i1'] })
  const route = (key = input.creationKey): Automation =>
    store.createAutomation({
      ...input,
      creationKey: key,
      precheck: null,
      projectId: '',
      workspaceMode: 'existing',
      workspaceId: null,
      timezone: 'UTC',
      dtstart: input.dtstart,
      rrule: input.rrule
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
      await new Promise((resolve) => setImmediate(resolve))
      return store.updateAutomationRun({ runId: run.id, status: 'dispatched' })
    },
    launch: () => undefined,
    once: null
  }
  let release: () => void = () => undefined
  const admission = new PrFeedbackAdmission({
    ledger: async () => ledgerOf(items),
    github: prFeedbackGitHub(async (path) => {
      const bare = path.split('?')[0]
      if (!github.has(bare)) {
        throw new Error(`no fixture for ${bare}`)
      }
      return github.get(bare)
    }),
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
    screen: ownerAccountIsSelf(async () => OWNER),
    now: () => T0,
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
  return { store, items, github, route, admission, event, runs, finish, release: () => release() }
}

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
    const automation = h.route()
    const at = AT
    h.github.set('repos/acme/widgets/pulls/7/reviews/9001', reviewPayload(9001, at))
    for (const id of [8001, 8002, 8003]) {
      h.github.set(`repos/acme/widgets/pulls/comments/${id}`, inlinePayload(id, 9001, at))
    }
    // A review and its three inline comments arrive together: one wake.
    const batch = [
      h.admission.deliver(automation.id, h.event(automation, 'review', 9001)),
      ...[8001, 8002, 8003].map((id) =>
        h.admission.deliver(automation.id, h.event(automation, 'review_comment', id))
      )
    ]
    await new Promise((resolve) => setImmediate(resolve))
    h.release()
    await Promise.all(batch)
    expect(h.runs(automation)).toHaveLength(1)
    expect(h.runs(automation)[0].eventKeys).toHaveLength(3)

    // That wake finished; a reply in the same thread is new feedback, so exactly one fresh wake.
    h.finish(automation)
    h.github.set(
      'repos/acme/widgets/pulls/comments/8004',
      inlinePayload(8004, 9002, at, { inReplyTo: 8001 })
    )
    const late = h.admission.deliver(automation.id, h.event(automation, 'review_comment', 8004))
    await new Promise((resolve) => setImmediate(resolve))
    h.release()
    await late
    expect(h.runs(automation)).toHaveLength(2)

    // Redelivered by the cloud, or found again by a catch-up read with its own key shape: nothing.
    h.finish(automation)
    await h.admission.deliver(automation.id, h.event(automation, 'review_comment', 8004))
    await h.admission.deliver(
      automation.id,
      h.event(automation, 'review_comment', 8004, { key: 'review_comment:8004' })
    )
    expect(h.runs(automation)).toHaveLength(2)
  })

  it('starts a new wake for feedback that arrives after the running turn took its prompt', async () => {
    const h = harness()
    const automation = h.route()
    const at = AT
    h.github.set('repos/acme/widgets/issues/comments/7001', issueCommentPayload(7001, at))
    h.github.set('repos/acme/widgets/issues/comments/7002', issueCommentPayload(7002, at))
    const first = h.admission.deliver(automation.id, h.event(automation, 'comment', 7001))
    await new Promise((resolve) => setImmediate(resolve))
    h.release()
    await first
    expect(h.runs(automation)[0].status).toBe('dispatched')
    const second = h.admission.deliver(automation.id, h.event(automation, 'comment', 7002))
    await new Promise((resolve) => setImmediate(resolve))
    h.release()
    await second
    expect(h.runs(automation)).toHaveLength(2)
  })

  it('never re-wakes a bot on an object after its route moved to another chat', async () => {
    const h = harness()
    const before = h.route()
    const at = AT
    h.github.set('repos/acme/widgets/issues/comments/7003', issueCommentPayload(7003, at))
    const first = h.admission.deliver(before.id, h.event(before, 'comment', 7003))
    await new Promise((resolve) => setImmediate(resolve))
    h.release()
    await first
    const after = h.route(prRouteKey({ botId: BOT, chatId: 'chat-2', subject: SUBJECT }))
    await h.admission.deliver(after.id, h.event(after, 'comment', 7003))
    expect(h.runs(after)).toHaveLength(0)
  })

  it('admits feedback on an older head as stale, and keeps the owner account quiet', async () => {
    const h = harness()
    const automation = h.route()
    const at = AT
    h.github.set(
      'repos/acme/widgets/pulls/comments/8100',
      inlinePayload(8100, 9100, at, { commit: OLD_HEAD })
    )
    h.github.set(
      'repos/acme/widgets/pulls/comments/8101',
      inlinePayload(8101, 9101, at, { login: OWNER })
    )
    const stale = h.admission.deliver(automation.id, h.event(automation, 'review_comment', 8100))
    await new Promise((resolve) => setImmediate(resolve))
    h.release()
    await stale
    expect(h.runs(automation)[0].event?.prFeedback).toMatchObject({
      objectId: '8100',
      reviewId: '9100',
      eventCommit: OLD_HEAD,
      headNow: HEAD,
      stale: true
    })
    h.finish(automation)
    await h.admission.deliver(automation.id, h.event(automation, 'review_comment', 8101))
    await h.admission.deliver(
      automation.id,
      h.event(automation, 'comment', 7100, { fromOwner: true })
    )
    expect(h.runs(automation)).toHaveLength(1)
  })
})
