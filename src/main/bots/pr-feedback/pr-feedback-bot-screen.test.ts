import { describe, expect, it } from 'vitest'
import type { PrFeedbackKind } from '../../../shared/pr-feedback/pr-feedback-facts'
import type { PrBotProfile } from '../../../shared/pr-feedback/pr-bot-profiles'
import { memoryBotItemsRemote } from '../../runtime/rpc/methods/orchestration/messaging/bot-recipient.test-fixture'
import { BotItemsStore } from '../bot-items-store'
import { botScreen } from './pr-feedback-bot-screen'
import { parsePrFeedbackObject } from './pr-feedback-github'
import {
  automationVerdictReview,
  bugbotFinding,
  bugbotRunReview,
  inlinePayload,
  issueCommentPayload,
  reviewPayload,
  SUBJECT
} from './__fixtures__/pr-feedback-github'

const H1 = '1'.repeat(40)
const H2 = '2'.repeat(40)
const H3 = '3'.repeat(40)
const H4 = '4'.repeat(40)
const AT = '2026-11-02T10:00:00Z'

/** The bot screen over the real items file; anyone it passes on comes back 'admitted' as 'human'. */
function screen(profiles: PrBotProfile[] = []) {
  const remote = memoryBotItemsRemote(BotItemsStore.open(':memory:'))
  const run = botScreen(
    { store: async () => remote, settings: () => ({ prBotProfiles: profiles }) },
    () => 'self'
  )
  return async (kind: PrFeedbackKind, payload: unknown) =>
    await run({
      botId: 'bot-1',
      subject: SUBJECT,
      automationId: 'route-1',
      event: {
        triggerId: 't',
        source: 'github',
        event: kind,
        key: `${kind}:1`,
        subject: SUBJECT,
        occurredAt: 0
      },
      object: parsePrFeedbackObject(kind, payload),
      head: null
    })
}

describe('review-bot posts on a routed PR', () => {
  it('wakes on findings and verdicts, quiets completion, and tells a re-post from a surviving finding', async () => {
    const see = screen()
    // Bugbot's run summary is quiet; its inline finding wakes, whatever the checks say.
    expect(await see('review', bugbotRunReview(10, AT, H1))).toBe('noise')
    expect(await see('review_comment', bugbotFinding(11, 10, AT, H1))).toEqual({ admitted: {} })
    // The same finding posted again on the same commit is a duplicate.
    expect(await see('review_comment', bugbotFinding(12, 10, AT, H1))).toBe('noise')
    // An automation's COMMENTED decision under the same login wakes.
    expect(
      await see('review', automationVerdictReview(13, AT, H1, 'a person should review this'))
    ).toEqual({
      admitted: {}
    })
    // After a fix, the same finding on the next head persists; screening it again answers the same.
    expect(await see('review', bugbotRunReview(20, AT, H2))).toBe('noise')
    expect(await see('review_comment', bugbotFinding(21, 20, AT, H2))).toEqual({
      admitted: { finding: 'persists' }
    })
    expect(await see('review_comment', bugbotFinding(21, 20, AT, H2))).toEqual({
      admitted: { finding: 'persists' }
    })
    // A run on H3 without it, then it is back on H4.
    expect(await see('review', bugbotRunReview(30, AT, H3, 0))).toBe('noise')
    expect(await see('review', bugbotRunReview(40, AT, H4))).toBe('noise')
    expect(await see('review_comment', bugbotFinding(41, 40, AT, H4))).toEqual({
      admitted: { finding: 'reintroduced' }
    })
    // A different finding is new.
    expect(
      await see('review_comment', bugbotFinding(42, 40, AT, H4, { title: 'Retry loop never ends' }))
    ).toEqual({ admitted: {} })
  })

  it('reads a bot reply in an agent thread by its content, and defaults unprofiled bots to inline only', async () => {
    const see = screen([{ login: 'ci-helper[bot]', quiet: ['Thanks, resolved'] }])
    const reply = (id: number, body: string, login = 'cursor[bot]') => ({
      ...inlinePayload(id, 900 + id, AT, { login, commit: H1, inReplyTo: 500 }),
      body
    })
    expect(await see('review_comment', reply(1, 'Still present after the latest commit.'))).toEqual(
      { admitted: {} }
    )
    expect(await see('review_comment', reply(2, 'Thanks, resolved.', 'ci-helper[bot]'))).toBe(
      'noise'
    )
    // A reply's empty review envelope and a bot approval have nothing to act on.
    expect(await see('review', reviewPayload(3, AT, 'cursor[bot]', H1))).toBe('noise')
    expect(
      await see('review', {
        ...automationVerdictReview(4, AT, H1, 'approved'),
        state: 'APPROVED'
      })
    ).toBe('noise')
    // Unprofiled: inline wakes, review bodies and PR comments stay quiet.
    const other = 'lint-runner[bot]'
    expect(await see('review_comment', reply(5, 'Unused import.', other))).toEqual({
      admitted: {}
    })
    expect(
      await see('review', { ...reviewPayload(6, AT, other, H1), body: 'Ran 12 checks.' })
    ).toBe('noise')
    expect(
      await see('comment', {
        ...issueCommentPayload(7, AT, other),
        user: { login: other, id: 1, type: 'Bot' }
      })
    ).toBe('noise')
    // People go on to attribution, even with a login that looks automated.
    expect(await see('review_comment', inlinePayload(8, 908, AT))).toBe('self')
    expect(
      await see('comment', { ...issueCommentPayload(9, AT, 'sam-reviewer'), body: 'Ship it?' })
    ).toBe('self')
  })
})
