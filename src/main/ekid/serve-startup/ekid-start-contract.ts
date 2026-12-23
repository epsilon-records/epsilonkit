import type { ServeReadiness } from '../../server/serve-readiness'
import type { EkidManagedStopContext } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'

export type EkidOptions = {
  port?: number
  json?: boolean
  noPairing?: boolean
  pairingAddress?: string
  /** Request a mobile-scoped pairing offer and terminal QR. */
  mobilePairing?: boolean
  grantDesktopControl?: boolean
  /** Print only the ephemeral-VM recipe line. */
  recipeJson?: boolean
  projectRoot?: string
  bind?: string
  /** Accept clients from public addresses, not only localhost, LAN and Tailscale. */
  allowPublic?: boolean
  /** Refuse public addresses even when grandfathered or otherwise accepted. */
  refusePublic?: boolean
  /** Slots have no browser client; eki serve supplies the installed app client. */
  webClientRoot?: string
}

export type EkidHandle = {
  readiness: ServeReadiness
  managedStop: EkidManagedStopContext
  stop(): Promise<void>
}
