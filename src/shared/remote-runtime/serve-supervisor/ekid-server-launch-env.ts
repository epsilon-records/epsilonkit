import { EKID_IDLE_TIMEOUT_ENV } from '../ekid-lifecycle/ekid-idle-exit-env'
import { EKID_MANAGED_ACTIVATION_ROOT_ENV } from './ekid-managed-launch-env'

/** WSL-host launch marker; SSH guests and WSLg retain their original PATH. */
export const EKID_WSL_HOST_ENV = 'ORCA_WSL_ORCAD_HOST'

/** Desktop-provided registry ID; guests cannot read it themselves. */
export const EKID_WSL_DISTRO_GUID_ENV = 'ORCA_WSL_DISTRO_GUID'

/** The AppImage file `eki serve` runs from: ekid's slot has no Electron, so its browser helper launches this. */
export const ORCA_SERVE_APPIMAGE_ENV = 'ORCA_SERVE_APPIMAGE'

/**
 * What a client puts in a server's launch env. A user's own `ekid` started from one of the
 * server's shells is not that server, so every pane scrubs these.
 */
export const EKID_SERVER_LAUNCH_ENV_KEYS = [
  // Not client-managed.
  EKID_MANAGED_ACTIVATION_ROOT_ENV,
  // Keeps the default idle window.
  EKID_IDLE_TIMEOUT_ENV,
  // Not a WSL host: no migration capabilities, no /mnt/c refusal, no account-push wait.
  EKID_WSL_HOST_ENV,
  EKID_WSL_DISTRO_GUID_ENV,
  // A user's own ekid must look up its own installed app.
  ORCA_SERVE_APPIMAGE_ENV
] as const
