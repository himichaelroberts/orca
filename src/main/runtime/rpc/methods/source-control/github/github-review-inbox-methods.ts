// The Activity inbox's review requests on this host. Marks are local attention only: nothing here writes
// to GitHub. Not offered to a shared bot's teammates.
import { defineMethod } from '../../../core'
import {
  ReviewInboxList,
  ReviewInboxMarkParams,
  ReviewInboxRefresh
} from '../../../../../../shared/rpc-contract/github/github-review-inbox-params'
import {
  parseReviewRequestKey,
  reviewRequestKey,
  type ReviewInboxSnapshot
} from '../../../../../../shared/github/review-inbox/review-inbox-types'
import {
  EMPTY_REVIEW_INBOX,
  ensureReviewInbox
} from '../../../../../github/review-inbox/review-inbox-service'

export const GITHUB_REVIEW_INBOX_METHODS = [
  defineMethod({
    name: 'github.reviewInbox.list',
    permission: 'workspace',
    share: 'not-shared',
    params: ReviewInboxList,
    handler: async (): Promise<ReviewInboxSnapshot> =>
      (await (await ensureReviewInbox())?.snapshot()) ?? EMPTY_REVIEW_INBOX
  }),
  defineMethod({
    name: 'github.reviewInbox.refresh',
    permission: 'workspace',
    share: 'not-shared',
    params: ReviewInboxRefresh,
    handler: async (): Promise<ReviewInboxSnapshot> => {
      const inbox = await ensureReviewInbox()
      if (!inbox) {
        return EMPTY_REVIEW_INBOX
      }
      await inbox.pollNow()
      return inbox.snapshot()
    }
  }),
  defineMethod({
    name: 'github.reviewInbox.mark',
    permission: 'workspace',
    share: 'not-shared',
    params: ReviewInboxMarkParams,
    handler: async (params): Promise<ReviewInboxSnapshot> => {
      const inbox = await ensureReviewInbox()
      if (!inbox) {
        return EMPTY_REVIEW_INBOX
      }
      const pr = parseReviewRequestKey(params.key)
      if (pr) {
        const key = reviewRequestKey(pr.owner, pr.repo, pr.number)
        await inbox.mark({ account: params.account, key }, params.mark)
      }
      return inbox.snapshot()
    }
  })
]
