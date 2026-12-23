import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type {
  WslHostAddStage,
  WslHostDeferredUpdate,
  WslHostPastLiveTerminals
} from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { EkidHostTransport } from '../../managed-server/install/ekid-host-transport'
import type { InstallLockWait } from '../../managed-server/install/remote-install-lock'
import type { EkidUpdateIntent } from '../../managed-server/lifecycle/ekid-managed-update-decision'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import type { WslEkidHostTarget } from './wsl-ekid-host-target'
import type { readWslEkidIncumbent } from './wsl-ekid-incumbent'
import type { EkidLaunchBlockedError } from '../../managed-server/activation/ekid-launch-blocked'

export type WslEkidLaunch =
  | {
      outcome: 'ready'
      distro: string
      /** The Lxss registration GUID for the deployment record's `distroId`; null if unreadable. */
      distroId: string | null
      /** The Linux account ekid runs as, which the host's record pins; null if unreadable. */
      linuxUser: string | null
      /** The distro's default account when it isn't `linuxUser`, for the host's "runs as" note. */
      defaultLinuxUser: string | null
      /** The loopback port ekid bound inside the distro (another one when the preferred was taken). */
      port: number
      fullVersion: string
      pid: number | null
      readiness: ServeReadiness
      holder: 'adopted' | 'spawned' | 'unverifiable'
      /** The pinned account's readable key differed from the paired one before launch. */
      pairedKeyChanged?: true
      /** An ekid the record did not name (e.g. left by a failed Remove), now recorded. */
      adoptedInstance?: { version: string; pid: number }
      /** Set when `fullVersion` is the incumbent because the update must wait. */
      deferredUpdate?: WslHostDeferredUpdate
    }
  | ({
      outcome: 'deferred'
      distro: string
      /** The incumbent could not start because the slot guard refused it; the deferral follows from that. */
      launchBlocked?: EkidLaunchBlockedError
    } & WslHostDeferredUpdate)

export type WslEkidDeployOptions = {
  /** The WSL environment's id; keys host-scoped state (wake dedupe). Defaults per distro. */
  environmentId?: string
  label?: string
  /** Defaults to a connect. */
  intent?: EkidUpdateIntent
  /** With intent `update`: pass live terminals (or a confirmed uncounted census), only over this build. */
  pastLiveTerminals?: WslHostPastLiveTerminals
  signal?: AbortSignal
  /** Defaults to one created over `userData`; the app should pass its shared instance. */
  holder?: WslDistroHolder
  createTransport?: (target: WslEkidHostTarget) => EkidHostTransport & { dispose?(): void }
  readRegistryId?: (distro: string) => Promise<string | null>
  readIncumbent?: typeof readWslEkidIncumbent
  /** This desktop's enrolled pairing, which the incumbent's terminal count authenticates with. */
  pairedOffer?: PairingOffer | null
  /** The ekid template to deploy from; defaults to the packaged one (the C10 lane swaps it). */
  templateDir?: string
  /** Refuse (quietly) rather than install a server the distro lacks: the launch connect. */
  requireInstalled?: boolean
  /** A no-boot connect's running check (E9), re-read before any further wake. */
  requireRunning?: () => Promise<boolean>
  onInstallLockWait?: (wait: InstallLockWait | null) => void
  /** Each step of the launch as it starts, for an Add's progress. */
  onStage?: (stage: WslHostAddStage) => void
}

/** What a bridge connect passes straight through to its deploy. */
export type WslEkidConnectDeployOptions = Pick<
  WslEkidDeployOptions,
  'pastLiveTerminals' | 'requireInstalled'
>
