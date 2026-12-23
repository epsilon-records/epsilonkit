import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { WslEkidHostTarget } from '../../wsl/ekid/wsl-ekid-host-target'
import type { RemoteInstallTransport } from './remote-install-transport'
import type { EkidLaunchDetach } from './ekid-remote-launch'

/** Host target for in-place local Linux ekid management without SSH or WSL. */
export type LocalEkidHostTarget = {
  readonly kind: 'local'
  readonly id: string
  readonly label: string
}

/** Only id/label have the same meaning across host kinds. */
export type EkidHostTarget = SshTarget | WslEkidHostTarget | LocalEkidHostTarget

export function isWslEkidHostTarget(target: EkidHostTarget): target is WslEkidHostTarget {
  return 'kind' in target && target.kind === 'wsl'
}

export function isLocalEkidHostTarget(target: EkidHostTarget): target is LocalEkidHostTarget {
  return 'kind' in target && target.kind === 'local'
}

export function isSshEkidHostTarget(target: EkidHostTarget): target is SshTarget {
  return !isWslEkidHostTarget(target) && !isLocalEkidHostTarget(target)
}

export type EkidHostTransport = RemoteInstallTransport & {
  readonly cleanupTransport?: EkidHostTransport
  /** Verify bytes in a new private payload. The caller owns publication and cleanup. */
  readonly uploadPrivatePayload?: (
    source: string,
    destination: string,
    signal?: AbortSignal
  ) => Promise<void>
  getTarget(): EkidHostTarget
  /** Absent on SSH, which detaches with nohup. */
  readonly ekidLaunchDetach?: EkidLaunchDetach
  /** Pass client-only host facts at launch; SSH adds none. */
  readonly ekidLaunchEnv?: (
    launch: EkidLaunchEnvRequest
  ) => Promise<readonly EkidLaunchEnvEntry[]>
  /** The same host with `signal` also cancelling every command; its cleanup transport stays uncancelled. */
  readonly withOperationSignal?: (signal: AbortSignal) => EkidHostTransport
  /** POSIX transport whose every host command first runs the fence statement. */
  readonly withCommandFence?: (fence: string) => EkidHostTransport
  /** True when exec channels forward an SSH agent over a persistent SSH session (ssh2 or ControlMaster). */
  readonly hasPersistentAgentForwarding?: () => boolean
  /** True once the underlying SSH session has been permanently disposed. */
  readonly isDisposed?: () => boolean
  /** Current SSH connection status when backed by an SshConnection. */
  readonly getState?: () => { status: string }
}

/** The slot being launched; entries only its own build understands must check the version. */
export type EkidLaunchEnvRequest = { readonly fullVersion: string }

/** `keep-existing` applies the value only when the launching shell has none, so a user's own setting wins. */
export type EkidLaunchEnvEntry = readonly [name: string, value: string, mode?: 'keep-existing']
