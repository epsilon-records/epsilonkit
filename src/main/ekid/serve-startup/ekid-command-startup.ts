import { startEkid } from '../host-runtime/ekid-entry'
import process from 'node:process'
import { EKID_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-managed-launch-env'
import { ORCA_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { resolveEkidInstallRoot, resolveUserDataPath } from '../host-runtime/ekid-app-paths'
import { configureEkidRemoteUpdaterForLaunch } from '../updates/ekid-remote-updater-eligibility'
import { EKID_USAGE, parseArgs } from './ekid-command-arguments'
import {
  installEkidShutdownSignals,
  type EkidShutdownTrigger
} from '../host-lifecycle/ekid-lifecycle'
import { installEkidProcessErrorGuards } from '../host-lifecycle/ekid-process-error-guards'
import { installEkidStopRequestListeners } from '../host-lifecycle/managed-stop/ekid-stop-request-listener'
import { prepareEkidManagedStop } from '../host-lifecycle/managed-stop/ekid-managed-stop-admission'
import { EKID_MANAGED_STOP_PREPARE_DEADLINE_MS } from '../host-lifecycle/managed-stop/ekid-stop-deadlines'
import { stopEkidAfterStartup } from '../host-lifecycle/ekid-stop-after-startup'
import { takeEkidSupervisorChannel } from '../host-lifecycle/ekid-supervisor-channel'
import { bindEkidIdleShutdown } from '../host-lifecycle/idle-exit/ekid-managed-idle-exit-host'

export type EkidLaunch = {
  /** A supervisor that performs cutovers holds this server's IPC channel. */
  supervisorOwned: boolean
  installRoot: string
  getShutdownTrigger: () => EkidShutdownTrigger | null
}

const defaultBeforeStart = (launch: EkidLaunch): Promise<unknown> =>
  configureEkidRemoteUpdaterForLaunch(
    {
      platform: process.platform,
      arch: process.arch,
      supervisorOwned: launch.supervisorOwned,
      supervised: process.env[ORCA_SERVE_SUPERVISED_ENV] === '1',
      managed: Boolean(process.env[EKID_MANAGED_ACTIVATION_ROOT_ENV])
    },
    {
      userDataPath: resolveUserDataPath(),
      installRoot: launch.installRoot,
      getShutdownTrigger: launch.getShutdownTrigger
    }
  )

let beforeStart: ((launch: EkidLaunch) => Promise<unknown>) | null = defaultBeforeStart

/** Runs once before the runtime starts, so RPC never serves without it. */
export function setEkidBeforeStartHook(hook: typeof beforeStart): void {
  beforeStart = hook
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(EKID_USAGE)
    return
  }
  // A supervised child must be stoppable by its supervisor before it can take the profile.
  const supervisor = takeEkidSupervisorChannel()
  if (supervisor.owned && !process.connected) {
    console.error('ekid: the supervisor is already gone; not starting')
    process.exit(1)
  }
  await supervisor.armed().catch((error: unknown) => {
    console.error(`ekid: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
  const installRoot = resolveEkidInstallRoot()
  let shutdownTrigger: EkidShutdownTrigger | null = null
  await beforeStart?.({
    supervisorOwned: supervisor.owned,
    installRoot,
    getShutdownTrigger: () => shutdownTrigger
  }).catch((error: unknown) => {
    console.warn('[ekid] A launch hook failed; starting without it', error)
  })
  // Fire-and-forget startup work can reject before its first await completes.
  installEkidProcessErrorGuards(() => shutdownTrigger)
  const startup = startEkid(options)
  const requestShutdown = installEkidShutdownSignals(() => stopEkidAfterStartup(startup))
  shutdownTrigger = requestShutdown
  const handle = await startup
  // Stop requests must name the runtime/instance established by startup.
  installEkidStopRequestListeners(
    (managedStop) =>
      requestShutdown(
        'stop request',
        undefined,
        0,
        managedStop
          ? {
              run: (signal) =>
                prepareEkidManagedStop(managedStop, undefined, undefined, undefined, signal),
              deadlineMs: EKID_MANAGED_STOP_PREPARE_DEADLINE_MS
            }
          : undefined
      ),
    {
      installRoot,
      managedStop: handle.managedStop
    }
  )
  bindEkidIdleShutdown(requestShutdown)
}
