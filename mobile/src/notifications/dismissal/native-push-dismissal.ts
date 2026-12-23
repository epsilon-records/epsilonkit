import type { EpsilonKitPushPayload } from '../payload-identity/push-payload'

export type NativeDismissal = {
  rememberAll(payloads: readonly EpsilonKitPushPayload[]): Promise<void>
  wasDismissed(payload: EpsilonKitPushPayload): Promise<boolean>
}
// Android and web use JavaScript storage; iOS requires the native ledger.
export const nativePushDismissal: NativeDismissal | null = null
