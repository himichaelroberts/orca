import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../rpc-param-primitives'

export const ReviewInboxList = lazyZodSchema(() => z.object({}).optional().default({}))

export const ReviewInboxRefresh = lazyZodSchema(() => z.object({}).optional().default({}))

export const ReviewInboxMarkParams = lazyZodSchema(() =>
  z.object({
    account: requiredString('Missing account'),
    key: z
      .string()
      .regex(/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+#[1-9]\d{0,9}$/, 'Invalid pull request key'),
    mark: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('read') }),
      z.object({ kind: z.literal('unread') }),
      z.object({ kind: z.literal('snooze'), until: z.number().int().positive() }),
      z.object({ kind: z.literal('unsnooze') })
    ])
  })
)
