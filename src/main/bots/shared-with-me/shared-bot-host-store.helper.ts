import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'

export const Text = lazyZodSchema(() => z.string().min(1))

export const SharedBotPhone = lazyZodSchema(() =>
  z.looseObject({
    phoneDeviceId: Text,
    hostDeviceId: Text,
    removed: z.literal(true).optional()
  })
)

export type SharedBotPhone = z.infer<typeof SharedBotPhone>
