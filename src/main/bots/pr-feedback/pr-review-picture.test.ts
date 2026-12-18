import { describe, expect, it } from 'vitest'
import { feedbackSince, parsePrHead, type PrFeedbackObject } from './pr-feedback-github'
import { isPrBotObject } from './pr-feedback-bot-screen'
import {
  parsePrReviewGraph,
  prReviewPicture,
  prReviewPictureLines,
  type PrReviewInput
} from './pr-review-picture'
import {
  automationVerdictReview,
  HEAD,
  inlinePayload,
  prPayload,
  reviewGraphPayload,
  reviewPayload,
  SUBJECT
} from './__fixtures__/pr-feedback-github'

type Thread = Parameters<typeof reviewGraphPayload>[0][number]

function read(
  reviews: unknown[],
  inline: unknown[],
  threads: Thread[],
  ownPosts: string[] = []
): PrReviewInput {
  const graph = parsePrReviewGraph(reviewGraphPayload(threads))
  return {
    subject: SUBJECT,
    head: parsePrHead(prPayload()),
    reviewDecision: graph.reviewDecision,
    mergeState: graph.mergeState,
    objects: [
      ...feedbackSince('review', [reviews], 0),
      ...feedbackSince('review_comment', [inline], 0)
    ],
    threads: graph.threads,
    threadsTruncated: graph.truncated,
    isBot: (object: PrFeedbackObject) => isPrBotObject(object, {}),
    ownPosts: new Set(ownPosts)
  }
}

const approved = (id: number, at: string, login = 'reviewer-a') => ({
  ...reviewPayload(id, at, login),
  state: 'APPROVED'
})
const inlineAt = (
  id: number,
  reviewId: number,
  at: string,
  login = 'reviewer-a',
  inReplyTo?: number
) => ({
  ...inlinePayload(id, reviewId, at, { login, ...(inReplyTo ? { inReplyTo } : {}) }),
  path: 'src/cache.ts',
  line: 48
})

describe('reading a pull request whole', () => {
  it('shows a later COMMENTED review and its open thread beside a still-valid approval', () => {
    // An approval at the head; later the same reviewer leaves an empty COMMENTED review with one
    // inline comment, the agent replies, and the thread stays open.
    const reviews = [
      approved(101, '2026-11-02T09:00:00Z'),
      automationVerdictReview(102, '2026-11-02T09:30:00Z', HEAD, 'a person should review this'),
      reviewPayload(103, '2026-11-03T08:00:00Z'),
      reviewPayload(104, '2026-11-03T08:30:00Z', 'owner-login'),
      reviewPayload(105, '2026-11-03T08:40:00Z', 'reviewer-b')
    ]
    const inline = [
      inlineAt(201, 103, '2026-11-03T08:00:00Z'),
      inlineAt(202, 104, '2026-11-03T08:30:00Z', 'owner-login', 201),
      inlineAt(160, 105, '2026-11-03T08:40:00Z', 'reviewer-b')
    ]
    // The read that reported green: approvals at the head only.
    expect(
      reviews
        .filter((review) => review.state === 'APPROVED' && review.commit_id === HEAD)
        .map((review) => review.id)
    ).toEqual([101])

    const input = read(
      reviews,
      inline,
      [
        {
          path: 'src/cache.ts',
          line: 48,
          resolved: false,
          by: ['reviewer-a', 'owner-login'],
          firstId: 201
        },
        { path: 'src/cache.ts', line: 48, resolved: true, by: ['reviewer-b'], firstId: 160 }
      ],
      ['202', '104']
    )
    const picture = prReviewPicture(input)

    const reviewer = picture.reviewers.find((entry) => entry.login === 'reviewer-a')
    expect(reviewer?.approval?.objectId).toBe('101')
    expect(reviewer?.latest).toMatchObject({ objectId: '103', state: 'COMMENTED' })
    expect(picture.reviewers.map((entry) => entry.login)).not.toContain('cursor[bot]')
    // The agent's own reply and a comment in a resolved thread are not feedback still to read.
    expect(picture.afterApproval.map((object) => object.objectId)).toEqual(['201'])
    expect(picture.unresolved).toEqual([
      expect.objectContaining({
        path: 'src/cache.ts',
        line: 48,
        startedBy: 'reviewer-a',
        lastBy: 'owner-login',
        replies: 2
      })
    ])
    const lines = prReviewPictureLines(input, picture)
    expect(lines).toContain(
      `- reviewer-a: APPROVED on ${HEAD.slice(0, 12)} (the head), 2026-11-02T09:00:00.000Z; then latest COMMENTED review 103, 2026-11-03T08:00:00.000Z https://github.com/acme/widgets/pull/7#pullrequestreview-103`
    )
    expect(lines.at(-1)).toBe(
      'Not ready on reviews: 1 unresolved thread; 1 post after an approval to read. That holds whatever reviewDecision says.'
    )
  })

  it('ends an approval on a change request, and is never ready without one', () => {
    const changed = prReviewPicture(
      read(
        [
          approved(1, '2026-11-02T09:00:00Z', 'reviewer-b'),
          {
            ...reviewPayload(2, '2026-11-02T10:00:00Z', 'reviewer-b'),
            state: 'CHANGES_REQUESTED',
            body: 'needs a test'
          }
        ],
        [],
        []
      )
    )
    expect(changed.reviewers).toEqual([
      expect.objectContaining({ login: 'reviewer-b', approval: null, requestsChanges: true })
    ])
    const none = read([reviewPayload(3, '2026-11-02T09:00:00Z')], [], [])
    expect(prReviewPictureLines(none, prReviewPicture(none)).at(-1)).toBe(
      'Not ready on reviews: no standing approval. That holds whatever reviewDecision says.'
    )
  })
})
