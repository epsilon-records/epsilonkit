// Proof-rig entry only, never built into a release: the server entry plus the updater wiring that
// production startup does not have yet. P12 moves this registration into the real entry.
import process from 'node:process'
import { EKID_MANAGED_ACTIVATION_ROOT_ENV } from '../../../../shared/remote-runtime/serve-supervisor/ekid-managed-launch-env'
import { resolveUserDataPath } from '../../host-runtime/ekid-app-paths'
import { setEkidBeforeStartHook } from '../../serve-startup/ekid-command-startup'
import { configureEkidRemoteUpdaterForLaunch } from '../ekid-remote-updater-eligibility'

setEkidBeforeStartHook((launch) =>
  configureEkidRemoteUpdaterForLaunch(
    {
      platform: process.platform,
      arch: process.arch,
      supervisorOwned: launch.supervisorOwned,
      managed: Boolean(process.env[EKID_MANAGED_ACTIVATION_ROOT_ENV])
    },
    {
      userDataPath: resolveUserDataPath(),
      installRoot: launch.installRoot,
      getShutdownTrigger: launch.getShutdownTrigger
    }
  )
)
// After the registration: the entry starts the server as it loads.
void import('../../main')
