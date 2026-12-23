import type { EkidManagedRuntimeStatus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import type { EkidActivationTransaction } from '../activation/ekid-activation-transaction'
import { readEkidActivationTransaction } from '../activation/ekid-activation-transaction-store'
import {
  requireManagedEkidEnvironment,
  resolveLinkedEkidContext
} from './ekid-managed-runtime-context'
import { currentManagedEkidUpdateDeferral } from './ekid-managed-update-deferrals'
import { findIncompleteManagedEkidMigration } from './ekid-managed-migration-status'
import { collectManagedTerminalCensus } from './ekid-terminal-census-client'
import { UNVERIFIABLE_EKID_TERMINAL_CENSUS } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { bundledManagedEkidVersion } from './ekid-managed-auto-update'
import { availableManagedEkidUpdate } from './ekid-managed-update-decision'

/** Read host records without repairing them. */
export async function getManagedEkidRuntimeStatus(
  userDataPath: string,
  selector: string,
  signal?: AbortSignal,
  options: { terminalCensus?: boolean } = {}
): Promise<EkidManagedRuntimeStatus> {
  const { environment, deployment } = await requireManagedEkidEnvironment(userDataPath, selector)
  const { status, record, serverTarget } = await runTargetLifecycle(
    deployment.sshTargetId,
    async () => {
      const context = await resolveLinkedEkidContext(environment, deployment, signal)
      const record = context.activationRecord
      const transaction = await readEkidActivationTransaction({
        conn: context.connection,
        host: context.host,
        remoteHome: context.remoteHome,
        signal
      })
      const status: EkidManagedRuntimeStatus = {
        environmentId: environment.id,
        sshTargetId: context.target.id,
        activeVersion: record.active,
        activeAppVersion: record.active ? (record.activeAppVersion ?? null) : null,
        previousVersion: record.previous,
        activatedAt: record.activatedAt,
        rollbackAvailable: Boolean(record.previous && record.snapshot),
        recovery: transaction ? managedRecoveryStatus(transaction) : null,
        terminals:
          options.terminalCensus === false
            ? UNVERIFIABLE_EKID_TERMINAL_CENSUS
            : await collectManagedTerminalCensus(userDataPath, environment, record),
        migration: migrationStatus(userDataPath, environment.id),
        deferredUpdate: currentManagedEkidUpdateDeferral(environment.id, record)
      }
      return { status, record, serverTarget: context.serverTarget }
    }
  )
  // Outside the host queue: hashing the local template must not hold up host actions.
  // A local template fault hides only the offer, never the host's status.
  const candidateVersion = await bundledManagedEkidVersion(serverTarget).catch(() => null)
  return {
    ...status,
    availableUpdate: availableManagedEkidUpdate({
      record,
      candidateVersion,
      appVersion: getAppEnvironment().getVersion(),
      deferredCandidateVersion: status.deferredUpdate?.candidateVersion ?? null
    })
  }
}

function managedRecoveryStatus(
  transaction: EkidActivationTransaction
): NonNullable<EkidManagedRuntimeStatus['recovery']> {
  switch (transaction.operation) {
    case 'activate':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.candidateVersion,
        startedAt: transaction.startedAt
      }
    case 'rollback':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.targetVersion,
        startedAt: transaction.startedAt
      }
    case 'decommission':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.activeVersion,
        startedAt: transaction.startedAt
      }
  }
}

function migrationStatus(
  userDataPath: string,
  environmentId: string
): EkidManagedRuntimeStatus['migration'] {
  const migration = findIncompleteManagedEkidMigration(userDataPath, environmentId)
  return migration
    ? { migrationId: migration.migrationId, phase: migration.phase, startedAt: migration.startedAt }
    : null
}
