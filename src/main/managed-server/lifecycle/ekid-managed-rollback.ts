import {
  redactRuntimeEnvironment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'

import type { EkidManagedRollbackResult } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { probeActiveEkidReadiness } from '../activation/ekid-active-readiness'
import { CURRENT_EKID_DAEMON_PROTOCOL } from '../activation/ekid-daemon-protocol-crossing'
import {
  managedEkidInstallDir,
  managedEkidSlot,
  resolveLinkedEkidContext
} from './ekid-managed-runtime-context'

import { readRemoteEkidBuildHash } from '../install/ekid-remote-build-hash'
import { rollbackEkid } from '../install/ekid-remote-rollback'
import { collectManagedTerminalCensus } from './ekid-terminal-census-client'
import { updateTerminalCounts } from '../activation/ekid-fenced-stop'
import { rollbackLiveChatRefusal } from './ekid-rollback-admission'
import { findIncompleteManagedEkidMigration } from './ekid-managed-migration-status'
import { latestEkidMigrationInto } from '../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-rollback-mark'
import { refreshMaintainedEkidPairing } from './ekid-maintenance-pairing-refresh'

import {
  type LifecycleArgs,
  withManagedEkidLifecycle,
  followLaunchedServerPort
} from './ekid-managed-lifecycle'

export async function rollbackManagedEkidEnvironment(
  userDataPath: string,
  args: LifecycleArgs
): Promise<EkidManagedRollbackResult> {
  return await withManagedEkidLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedEkidContext(environment, deployment, args.signal)
      const record = context.activationRecord
      const target = record.previous
      if (!target) {
        return {
          outcome: 'refused',
          code: 'ekid_rollback_no_target',
          reason: 'This server has no previous version to roll back to.'
        }
      }
      const crossing = migrationRollbackRefusal(userDataPath, environment, record.activatedAt)
      if (crossing) {
        return crossing
      }
      const slot = managedEkidSlot(context, deployment.remotePort, args.signal)
      const targetDir = managedEkidInstallDir(context, target)
      const { countFirst, ...recount } = updateTerminalCounts((options) =>
        collectManagedTerminalCensus(userDataPath, environment, record, undefined, options)
      )
      // Recount under lock before rollback stop; this initial census closes no admission.
      const census = await countFirst()
      const chats = rollbackLiveChatRefusal(census)
      if (chats) {
        return chats
      }
      // Require idle because this client cannot prove the older build's daemon protocol attaches to live terminals.
      if (census.liveSessions !== 0) {
        return {
          outcome: 'refused',
          code:
            census.liveSessions === null
              ? 'ekid_rollback_census_unavailable'
              : 'ekid_rollback_terminals_running',
          reason:
            census.liveSessions === null
              ? 'The server could not count its terminals and kept chats. Retry when it answers.'
              : 'Close any terminals or kept chats on this server before rolling it back.'
        }
      }
      const targetBuildHash = await readRemoteEkidBuildHash(slot, targetDir)
      const result = await rollbackEkid({
        ...slot,
        record,
        census,
        ...recount,
        targetBuildHash,
        targetDaemonProtocol: CURRENT_EKID_DAEMON_PROTOCOL
      })
      if (result.outcome !== 'rolled-back') {
        return result
      }
      const readiness = await probeActiveEkidReadiness(
        { ...slot, remoteInstallDir: targetDir },
        { buildHash: targetBuildHash, fullVersion: result.target }
      )
      const updated = await refreshMaintainedEkidPairing(userDataPath, environment.id, readiness)
      await followLaunchedServerPort(userDataPath, environment.id)
      return {
        outcome: 'rolled-back',
        environment: redactRuntimeEnvironment(updated),
        activeVersion: result.target,
        discarded: result.discarded
      }
    }
  )
}

/** A post-activation migration is absent from the rollback snapshot; restoring it would discard imported state. */
function migrationRollbackRefusal(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  activatedAt: string | null
): EkidManagedRollbackResult | null {
  if (findIncompleteManagedEkidMigration(userDataPath, environment.id)) {
    return {
      outcome: 'refused',
      code: 'ekid_rollback_migration_in_progress',
      reason: 'A migration into this server is still running. Finish it before rolling back.'
    }
  }
  const migratedAt = latestEkidMigrationInto(userDataPath, environment)
  if (migratedAt && (activatedAt === null || Date.parse(activatedAt) < Date.parse(migratedAt))) {
    return {
      outcome: 'refused',
      code: 'ekid_rollback_crosses_migration',
      reason:
        "The previous version's state predates the projects migrated onto this server; " +
        'rolling back would lose them. Deploy forward instead.'
    }
  }
  return null
}
