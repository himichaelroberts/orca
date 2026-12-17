import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

/** `bots.transplant.import`: a bundle on this computer, made by `orca bot transplant export`. */
export const BotTransplantImport = lazyZodSchema(() =>
  z.object({
    bundlePath: z.string().min(1).max(4096),
    dryRun: z.boolean().optional()
  })
)
