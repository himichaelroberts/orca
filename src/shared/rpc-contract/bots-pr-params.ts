import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { OptionalString, requiredString } from './rpc-param-primitives'

// `orca bot pr`: an agent's own post on a pull request, recorded so its webhook never wakes it.
export const BotsPrPost = lazyZodSchema(() =>
  z.object({
    callerSessionId: OptionalString,
    pr: requiredString('Name the pull request as owner/repo#123.'),
    kind: z.enum(['comment', 'reply', 'review']),
    text: z.string().min(1, 'Missing --text').max(65_536),
    to: z.string().regex(/^\d+$/, '--to takes a review comment id').optional(),
    // review and event are parsed only so main can refuse them by name: agents never review.
    event: z.enum(['COMMENT', 'APPROVE', 'REQUEST_CHANGES']).optional()
  })
)

// `orca bot pr status`: a pull request's reviews read whole, for deciding whether it is ready.
export const BotsPrStatus = lazyZodSchema(() =>
  z.object({ pr: requiredString('Name the pull request as owner/repo#123.') })
)
