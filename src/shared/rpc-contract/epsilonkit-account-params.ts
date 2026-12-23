import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const EpsilonKitAccountSignInStartParams = lazyZodSchema(() =>
  z.object({
    switchAccount: z.boolean().optional(),
    /** The person approves in a browser and the host finishes on its own; no code is relayed. */
    approveInBrowser: z.boolean().optional()
  })
)

export const EpsilonKitAccountSignInFlowParams = lazyZodSchema(() =>
  z.object({ flowId: z.string().min(1).max(64) })
)

export const EpsilonKitAccountSignInWaitParams = lazyZodSchema(() =>
  EpsilonKitAccountSignInFlowParams.extend({
    afterRevision: z.number().int().nonnegative().default(0)
  })
)

export const EpsilonKitAccountSignInCompleteParams = lazyZodSchema(() =>
  EpsilonKitAccountSignInFlowParams.extend({
    code: z
      .string()
      .trim()
      .min(1, 'Paste the code from the sign-in page.')
      .max(4_096)
      .regex(/^[^\s\p{Cc}]+$/u, 'That code has spaces or line breaks in it. Copy it again.'),
    state: z.string().min(1).max(512),
    redirectUri: z.string().url().max(2_048)
  })
)

export const EpsilonKitAccountSelectOrgParams = lazyZodSchema(() =>
  z.object({ orgId: z.string().trim().min(1).max(256) })
)

export const EpsilonKitAccountUnsubscribeParams = lazyZodSchema(() =>
  z.object({ subscriptionId: z.string().min(1) })
)
