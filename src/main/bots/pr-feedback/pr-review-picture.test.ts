import { describe, expect, it } from 'vitest'
import { feedbackSince, parsePrHead, type PrFeedbackObject } from './pr-feedback-github'
import { isPrBotObject } from './pr-feedback-bot-screen'
import { parsePrReviewGraph, prReviewPicture, prReviewPictureLines } from './pr-review-picture'
import {
  automationVerdictReview,
  HEAD,
  inlinePayload,
  prPayload,
  reviewGraphPayload,
  reviewPayload,
  SUBJECT
} from './__fixtures__/pr-feedback-github'

describe('reading a pull request whole', () => {
  it('shows a later COMMENTED review and its open thread beside a still-valid approval', () => {
    // An approval at the head; hours later the same reviewer leaves an empty COMMENTED review with
    // one inline comment, the owner's account replies, and the thread stays open.
    const reviews = [
      { ...reviewPayload(101, '2026-11-02T17:57:00Z'), state: 'APPROVED' },
      automationVerdictReview(102, '2026-11-02T18:10:00Z', HEAD, 'needs human'),
      reviewPayload(103, '2026-11-03T00:16:38Z'),
      reviewPayload(104, '2026-11-03T00:26:25Z', 'owner-login')
    ]
    const inline = [
      { ...inlinePayload(201, 103, '2026-11-03T00:16:38Z'), line: 391, path: 'tools/gate.py' },
      {
        ...inlinePayload(202, 104, '2026-11-03T00:26:25Z', {
          login: 'owner-login',
          inReplyTo: 201
        }),
        line: 391,
        path: 'tools/gate.py'
      }
    ]
    const objects: PrFeedbackObject[] = [
      ...feedbackSince('review', [reviews], 0),
      ...feedbackSince('review_comment', [inline], 0)
    ]
    // The read that reported green: approvals at the head only.
    expect(
      reviews
        .filter((review) => review.state === 'APPROVED' && review.commit_id === HEAD)
        .map((review) => review.id)
    ).toEqual([101])

    const graph = parsePrReviewGraph(
      reviewGraphPayload([
        {
          path: 'tools/gate.py',
          line: 391,
          resolved: false,
          by: ['reviewer-a', 'owner-login'],
          firstId: 201
        },
        { path: 'src/old.ts', line: 3, resolved: true, by: ['reviewer-a'], firstId: 150 }
      ])
    )
    const input = {
      subject: SUBJECT,
      head: parsePrHead(prPayload()),
      reviewDecision: graph.reviewDecision,
      mergeState: graph.mergeState,
      objects,
      threads: graph.threads,
      threadsTruncated: graph.truncated,
      isBot: (object: PrFeedbackObject) => isPrBotObject(object, {})
    }
    const picture = prReviewPicture(input)

    const reviewer = picture.reviewers.find((entry) => entry.login === 'reviewer-a')
    expect(reviewer?.approval?.objectId).toBe('101')
    expect(reviewer?.latest).toMatchObject({ objectId: '103', state: 'COMMENTED' })
    expect(picture.reviewers.map((entry) => entry.login)).not.toContain('cursor[bot]')
    expect(picture.afterApproval.map((object) => object.objectId)).toEqual(['201', '202'])
    expect(picture.unresolved).toEqual([
      expect.objectContaining({
        path: 'tools/gate.py',
        line: 391,
        startedBy: 'reviewer-a',
        lastBy: 'owner-login',
        replies: 2
      })
    ])
    const lines = prReviewPictureLines(input, picture)
    expect(lines).toContain(
      `- reviewer-a: APPROVED on ${HEAD.slice(0, 12)} (the head), 2026-11-02T17:57:00.000Z; then latest reviewer-a: COMMENTED review 103, 2026-11-03T00:16:38.000Z https://github.com/acme/widgets/pull/7#pullrequestreview-103`
    )
    expect(lines.at(-1)).toMatch(
      /^Not ready on reviews: 1 unresolved thread and 2 posts after an approval/
    )
  })
})
