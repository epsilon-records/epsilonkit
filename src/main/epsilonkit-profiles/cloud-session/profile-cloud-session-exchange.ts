import type {
  EpsilonKitCloudCapabilities,
  EpsilonKitCloudOrgSummary,
  EpsilonKitProfileCloudSummary
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'

export type EpsilonKitCloudSessionExchangeResponse = {
  accessToken: string
  refreshToken: string
  expiresAt: number
  cloud: EpsilonKitProfileCloudSummary
  organizations?: EpsilonKitCloudOrgSummary[]
  capabilities: EpsilonKitCloudCapabilities
  /** From a refresh that sent this install's machine id, on an auth service that issues it. */
  wakeToken?: EpsilonKitCloudWakeToken
}

/** Opens the invite wake socket only; refused as any other token. */
export type EpsilonKitCloudWakeToken = { token: string; expiresAt: number }
