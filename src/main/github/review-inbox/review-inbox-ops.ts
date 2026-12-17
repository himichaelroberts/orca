// The review store's calls the bots DB worker answers, and their async shape on the main side.
import { join } from 'node:path'
import type { ReviewInboxStore } from './review-inbox-store'

export const REVIEW_INBOX_OPS = [
  'rowsOf',
  'listed',
  'upsert',
  'mark',
  'prune'
] as const satisfies readonly (keyof ReviewInboxStore)[]

export type ReviewInboxOp = (typeof REVIEW_INBOX_OPS)[number]

export type ReviewInboxRemote = {
  [K in ReviewInboxOp]: ReviewInboxStore[K] extends (...args: infer A) => infer R
    ? (...args: A) => Promise<R>
    : never
}

export function reviewInboxStoreFile(userDataPath: string): string {
  return join(userDataPath, 'review-inbox.sqlite')
}

export function isReviewInboxOp(op: string): op is ReviewInboxOp {
  return REVIEW_INBOX_OPS.some((entry) => entry === op)
}

export function callReviewInboxOp(
  store: ReviewInboxStore,
  op: ReviewInboxOp,
  args: readonly unknown[]
): unknown {
  const method: (...args: never[]) => unknown = store[op]
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the args crossed the worker boundary from a ReviewInboxRemote call of this same op.
  return method.apply(store, args as never[])
}

/** A store opened in this process (tests), behind the same async shape. */
export function inProcessReviewInbox(store: ReviewInboxStore): ReviewInboxRemote {
  const remote = Object.fromEntries(
    REVIEW_INBOX_OPS.map((op) => [
      op,
      async (...args: unknown[]) => callReviewInboxOp(store, op, args)
    ])
  )
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: each op forwards its own arguments to the store method of that name.
  return remote as unknown as ReviewInboxRemote
}
