import {
  isRetainedEkidMigrationSourceCutover,
  type EkidMigrationSourceCutover
} from '../../../shared/ekid-migration/ekid-migration-source-cutover'
import {
  getEkidSshDeployment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { listEkidMigrationSourceCutovers } from '../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'

type EkidManagedPendingMigration = {
  migrationId: string
  environmentId: string
  name: string
  sshTargetId: string
  phase: EkidMigrationSourceCutover['phase']
  startedAt: string
}

/** Unreadable journals must not look like absent migrations. */
export function listPendingManagedEkidMigrations(
  userDataPath: string
): EkidManagedPendingMigration[] {
  return (
    listEkidMigrationSourceCutovers(userDataPath)
      // Committed/retained journals preserve downgrade recovery, not pending migration work.
      .filter(
        (cutover) =>
          cutover.phase !== 'source-retired' && !isRetainedEkidMigrationSourceCutover(cutover)
      )
      .map((cutover) => ({
        migrationId: cutover.migrationId,
        environmentId: cutover.destinationEnvironmentId,
        name: cutover.destinationName,
        sshTargetId: cutover.sshTargetId,
        phase: cutover.phase,
        startedAt: cutover.startedAt
      }))
  )
}

export function findIncompleteManagedEkidMigration(
  userDataPath: string,
  environmentId: string
): EkidManagedPendingMigration | null {
  return (
    listPendingManagedEkidMigrations(userDataPath).find(
      (migration) => migration.environmentId === environmentId
    ) ?? null
  )
}

export function environmentMatchesManagedEkidCutover(
  environment: KnownRuntimeEnvironment,
  cutover: EkidMigrationSourceCutover
): boolean {
  const deployment = getEkidSshDeployment(environment)
  return (
    environment.id === cutover.destinationEnvironmentId &&
    environment.name === cutover.destinationName &&
    deployment?.sshTargetId === cutover.sshTargetId &&
    deployment.sshTargetGeneration === cutover.sshTargetGeneration
  )
}
