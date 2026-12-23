import type { EkidManagedRestartResult } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import {
  ekidLaunchSshSessionProbeCommand,
  parseEkidLaunchSshSession,
  recordsEkidLaunchSshSession,
  type EkidLaunchSshSession
} from '../install/ekid-launch-ssh-session'
import { withManagedEkidLifecycle } from './ekid-managed-lifecycle'
import {
  managedEkidInstallDir,
  managedEkidSlot,
  requireManagedEkidEnvironment,
  requireManagedEkidInfrastructure,
  resolveLinkedEkidContext
} from './ekid-managed-runtime-context'
import { resolveEkidRemoteContext } from '../install/ekid-remote-context'

import { rebuildEkidManagedTunnel } from './ekid-managed-tunnel'
import { wakeStoppedManagedEkid } from './ekid-managed-wake'
import { ekidSlotDir } from '../activation/ekid-recovery-slot'
import { execEkidRemote } from '../install/ekid-remote-runtime-control'
import { collectManagedTerminalCensus } from './ekid-terminal-census-client'
import { updateTerminalCounts } from '../activation/ekid-fenced-stop'
import { stopIdleEkidForRestart } from './ekid-idle-restart-stop'
import { englishTranslate } from '../../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../../runtime/construction/runtime-desktop-surface'

export async function readManagedEkidLaunchSshSession(
  userDataPath: string,
  environmentId: string
): Promise<EkidLaunchSshSession> {
  const { deployment } = await requireManagedEkidEnvironment(userDataPath, environmentId)
  const { connectionManager, targetStore } = requireManagedEkidInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  // Background checks must not reconnect hosts the user left.
  const connection =
    target && connectionManager.getState(target.id)?.status === 'connected'
      ? (connectionManager.getConnection(target.id) ?? null)
      : null
  if (!target || !connection) {
    return 'unverifiable'
  }
  const context = await resolveEkidRemoteContext(target, connection)
  if (!recordsEkidLaunchSshSession(context.host)) {
    return 'not-applicable'
  }
  const active = context.activationRecord.active
  if (!active) {
    return 'not-recorded'
  }
  return parseEkidLaunchSshSession(
    await execEkidRemote(
      { conn: context.connection, host: context.host },
      ekidLaunchSshSessionProbeCommand(
        context.host,
        managedEkidInstallDir(context, active),
        context.userDataDir
      )
    )
  )
}

/** Restart only without terminals: surviving daemons retain the old SSH-session attribution. */
export async function restartManagedEkidEnvironment(
  userDataPath: string,
  selector: string
): Promise<EkidManagedRestartResult> {
  return await withManagedEkidLifecycle(
    userDataPath,
    selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedEkidContext(environment, deployment)
      if (!context.activationRecord.active) {
        const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
        return {
          outcome: 'not-restarted',
          reason: translate(
            'settings.recoverServer.errors.noActivatedServer',
            'This host has no activated EpsilonKit server.'
          )
        }
      }
      const counts = updateTerminalCounts((options) =>
        collectManagedTerminalCensus(
          userDataPath,
          environment,
          context.activationRecord,
          undefined,
          options
        )
      )
      // Reject live terminals before waiting for the host lock.
      const census = await counts.countFirst()
      if (census.liveSessions !== 0) {
        return {
          outcome: 'terminals-running',
          liveSessions: census.liveSessions,
          liveRelays: census.liveRelays
        }
      }
      const slot = managedEkidSlot(context, deployment.remotePort)
      const stopped = await stopIdleEkidForRestart(slot, counts)
      if (stopped.state === 'terminals-running') {
        return {
          outcome: 'terminals-running',
          liveSessions: stopped.liveSessions,
          liveRelays: stopped.liveRelays
        }
      }
      if (stopped.state === 'kept') {
        return { outcome: 'not-restarted', reason: stopped.reason }
      }
      // Wake even when daemon retirement failed: the stopped server cannot serve clients.
      const wake = await wakeStoppedManagedEkid(slot)
      if (wake.outcome !== 'started' && wake.outcome !== 'serving') {
        const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
        return {
          outcome: 'not-restarted',
          reason:
            wake.outcome === 'recovery-refused'
              ? wake.reason
              : translate(
                  'settings.recoverServer.errors.stoppedButDidNotStart',
                  'This host’s EpsilonKit server stopped but did not start again ({{outcome}}); reconnect to start it.',
                  { outcome: wake.outcome }
                )
        }
      }
      // Restart may bind a different port than the existing forward.
      await rebuildEkidManagedTunnel(userDataPath, environment.id)
      const dir = ekidSlotDir(slot, stopped.version)
      if (stopped.state === 'daemon-kept') {
        // A retained daemon keeps old attribution, so preserve the warning.
        return { outcome: 'not-restarted', reason: stopped.reason }
      }
      const session = parseEkidLaunchSshSession(
        await execEkidRemote(
          slot,
          ekidLaunchSshSessionProbeCommand(slot.host, dir, slot.userDataDir)
        )
      )
      if (session === 'exited') {
        const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
        return {
          outcome: 'not-restarted',
          reason: translate(
            'settings.recoverServer.errors.restartedEndedSshSession',
            'This host’s EpsilonKit server restarted, but its terminals still belong to an SSH session that has ended: its terminal daemon was still running, or this connection opens a new SSH session for each command. Turn on SSH connection reuse for this host if it is off, then restart again.'
          )
        }
      }
      return { outcome: 'restarted', environmentId: environment.id }
    }
  )
}
