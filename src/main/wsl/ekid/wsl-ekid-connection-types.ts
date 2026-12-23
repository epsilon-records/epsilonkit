import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { EkidTunnelIdentity } from '../../managed-server/lifecycle/ekid-managed-tunnel-identity'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { EkidHostTransport } from '../../managed-server/install/ekid-host-transport'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import type { WslEkidConnectionStatus } from './wsl-ekid-connection-status'
import type { WslEkidDeployOptions, WslEkidLaunch } from './wsl-ekid-launch-contract'
import type { WslEkidHostTarget } from './wsl-ekid-host-target'
import type { WslEkidPairingRecovery } from './wsl-ekid-pairing-identity'
import type { WslEkidStdioBridgeOptions } from './wsl-ekid-stdio-bridge'

/** One open bridge to a distro's ekid, as the connection manager publishes it. */
export type WslEkidConnection = {
  distro: string
  environmentId: string
  /** The loopback port on this machine the pairing offer points at. */
  localPort: number
  /** ekid's port inside the distro. */
  remotePort: number
  fullVersion: string
  /** ekid's pid inside the distro, from its pid file; null when unreadable. */
  pid: number | null
  /** The Linux account ekid runs as; null when the launch couldn't read it. */
  linuxUser: string | null
  /** The distro's default account when it differs from `linuxUser`. */
  defaultLinuxUser: string | null
  /** ekid's pairing code, with its endpoint rewritten to `ws://127.0.0.1:<localPort>`. */
  pairingOffer: string
  /** An app update the incumbent `fullVersion` is waiting to take (live terminals). */
  deferredUpdate: WslHostDeferredUpdate | null
  close(): Promise<void>
}

export type WslEkidConnectionDependencies = {
  holder?: WslDistroHolder
  getPairingOffer?: (environmentId: string) => PairingOffer | null | Promise<PairingOffer | null>
  /** The bridge port the host's record saved: rebinding it keeps the pairing across app restarts. */
  recordedLocalPort?: (environmentId: string) => number | null | Promise<number | null>
  deployAndLaunch?: (distro: string, options: WslEkidDeployOptions) => Promise<WslEkidLaunch>
  createTransport?: (target: WslEkidHostTarget) => EkidHostTransport
  listen?: (
    transport: EkidHostTransport,
    options: WslEkidStdioBridgeOptions
  ) => Promise<StartedPortForward>
  verifyIdentity?: (pairingOffer: string, readiness: ServeReadiness) => Promise<EkidTunnelIdentity>
  /** Re-pairs a refused enrolled token; without it a refusal fails the connect. */
  pairingRecovery?: Omit<WslEkidPairingRecovery, 'environmentId'>
  /** A connection (re)opened, its offer changed, or its status moved; null once it closed. */
  onChange?: (
    distro: string,
    connection: WslEkidConnection | null,
    status: WslEkidConnectionStatus
  ) => void
}
