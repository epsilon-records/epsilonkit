import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** The previous ekid on this data root died on this boot without releasing its instance lock. */
export const EkidUnexpectedExitSchema = lazyZodSchema(() =>
  z.object({
    pid: z.number().int().positive(),
    version: z.string().max(255),
    /** When the exited run took the lock. */
    acquiredAt: z.iso.datetime({ offset: true })
  })
)

export type EkidUnexpectedExit = z.infer<typeof EkidUnexpectedExitSchema>
