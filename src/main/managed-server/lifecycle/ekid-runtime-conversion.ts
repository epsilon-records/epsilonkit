// Resume journaled migrations after lost contact; source rows stay authoritative until proven commit.
// Retain source rows afterwards for downgrade compatibility.
import { randomUUID } from 'node:crypto'
import type { EkidManagedConversionResult } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import type { EkidMigrationSourceCutover } from '../../../shared/ekid-migration/ekid-migration-source-cutover'
import { recordManagedEkidMigration } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-ekid-store'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  getEkidSshDeployment,
  redactRuntimeEnvironment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import { environmentMatchesManagedEkidCutover } from './ekid-managed-migration-status'
import { requireManagedEkidInfrastructure } from './ekid-managed-runtime-context'
import { ensureEkidManagedTunnel } from './ekid-managed-tunnel'
import {
  commitEkidMigrationDestination,
  type EkidMigrationDestinationCatalog
} from '../migration/cutover/ekid-migration-cutover-coordinator'
import {
  findEkidMigrationSourceCutoverForTarget,
  removeEkidMigrationJournalsForDestination
} from '../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { CensusHostRelayTerminals } from '../../ssh/migration-source/ekid-migration-terminal-gate'
import { createManagedEkidEnvironment } from './ekid-runtime-deployment'
import { createSshRelayMigrationSource } from '../../ssh/migration-source/ekid-migration-ssh-relay-source'
import {
  leaveBehindClearsEkidMigrationBlockers,
  onlyLeavableEkidMigrationBlockers
} from '../../ssh/targets/ssh-target-ekid-preflight'
import { EKID_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON } from '../../ssh/migration-source/ekid-migration-source-fence'
import type { EkidMigrationPaneLeasePredicate } from '../../ssh/migration-source/ekid-migration-bridged-panes'
import { retainEkidMigrationSource } from '../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-source-retention'
import {
  enableMovedEkidAutomations,
  type EnableServerAutomation
} from '../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-moved-automations'
import {
  linkedEkidMigrationCutoverPort,
  linkedEkidMigrationProjects,
  linkServerHeldRepositories
} from '../migration/linking/ekid-migration-repository-link'
import type { EkidServerRepository } from '../migration/linking/ekid-server-repositories'
import type { EkidServerFolderCatalog } from '../migration/linking/ekid-server-folder-workspaces'

export type EkidManagedConversionArgs = {
  sshTargetId: string
  name: string
  censusHost?: ((target: SshTarget) => ReturnType<CensusHostRelayTerminals>) | null
  isBridgedPaneLease?: EkidMigrationPaneLeasePredicate
  destinationFor: (environment: KnownRuntimeEnvironment) => EkidMigrationDestinationCatalog
  /** Link matching host paths to existing server projects. */
  serverRepositoriesFor?: (environment: KnownRuntimeEnvironment) => Promise<EkidServerRepository[]>
  /** Link folder workspaces already present from earlier moves. */
  serverFolderCatalogFor?: (
    environment: KnownRuntimeEnvironment
  ) => Promise<EkidServerFolderCatalog>
  releaseDirectSession?: (sshTargetId: string) => Promise<void>
  /** Re-enables moved automations that ran on this desktop. */
  serverAutomationEnablerFor?: (environment: KnownRuntimeEnvironment) => EnableServerAutomation
  now?: () => Date
  signal?: AbortSignal
}

export async function convertSshTargetToManagedEkid(
  userDataPath: string,
  args: EkidManagedConversionArgs
): Promise<EkidManagedConversionResult> {
  const fenced = await fenceOrResume(userDataPath, args)
  if ('outcome' in fenced) {
    return fenced
  }
  const deployed = await createManagedEkidEnvironment(userDataPath, {
    name: fenced.destinationName,
    sshTargetId: fenced.sshTargetId,
    migration: true,
    signal: args.signal
  })
  if (deployed.outcome === 'deferred') {
    return deployed // Retain fence and journal for a later resume.
  }
  const environment = (await listEnvironments(userDataPath)).find(
    (entry) => entry.id === fenced.destinationEnvironmentId
  )
  if (!environment || !environmentMatchesManagedEkidCutover(environment, fenced)) {
    throw new Error('ekid_migration_destination_environment_mismatch')
  }
  // Record before commit so crashes cannot allow rollback across migrated state.
  await recordManagedEkidMigration(
    userDataPath,
    environment.id,
    (args.now ?? (() => new Date()))().toISOString()
  )
  // Tunnel repair may replace pairing credentials; use its returned environment for every request.
  const marked = await ensureEkidManagedTunnel(userDataPath, environment.id)
  const { claims, targetStore } = requireManagedEkidInfrastructure()
  const store = targetStore.getEkidMigrationSource()
  const destination = args.destinationFor(marked)
  const serverRepositoriesFor = args.serverRepositoriesFor
  const serverFolderCatalogFor = args.serverFolderCatalogFor
  let linked: Pick<EkidMigrationSourceCutover, 'linkedRepositoryIds' | 'linkedFolderWorkspaceIds'> =
    {}
  const committed = await runTargetLifecycle(fenced.sshTargetId, async () => {
    const journaled = requireJournaledCutover(userDataPath, fenced)
    const cutover = serverRepositoriesFor
      ? await linkServerHeldRepositories({
          userDataPath,
          store,
          claims,
          cutover: journaled,
          destination,
          serverRepositories: () => serverRepositoriesFor(marked),
          ...(serverFolderCatalogFor
            ? { serverFolderCatalog: () => serverFolderCatalogFor(marked) }
            : {}),
          now: args.now
        })
      : journaled
    linked = cutover
    return commitEkidMigrationDestination(
      {
        userDataPath,
        store,
        claims,
        source: linkedEkidMigrationCutoverPort({ userDataPath, store, claims, cutover }),
        destination,
        now: args.now
      },
      cutover.migrationId
    )
  })
  if (committed.phase !== 'destination-committed' && committed.phase !== 'source-retired') {
    throw new Error(`ekid_migration_commit_not_proven:${committed.phase}`)
  }
  let automationsLeftDisabled = 0
  if (committed.phase === 'destination-committed') {
    await retainEkidMigrationSource(userDataPath, committed.migrationId, store, args.now)
    if (args.serverAutomationEnablerFor) {
      automationsLeftDisabled = await enableMovedEkidAutomations(
        userDataPath,
        committed.migrationId,
        args.serverAutomationEnablerFor(marked)
      ).catch((error: unknown) => {
        console.warn('[ssh] Could not re-enable moved automations:', error)
        return 0
      })
    }
  }
  const linkedProjects = linkedEkidMigrationProjects(store, linked)
  return {
    outcome: 'converted',
    environment: redactRuntimeEnvironment(marked),
    migrationId: committed.migrationId,
    ...(linkedProjects.length > 0 ? { linkedProjects } : {}),
    ...(automationsLeftDisabled > 0 ? { automationsLeftDisabled } : {})
  }
}

async function fenceOrResume(
  userDataPath: string,
  args: EkidManagedConversionArgs
): Promise<
  EkidMigrationSourceCutover | Extract<EkidManagedConversionResult, { outcome: 'refused' }>
> {
  const { claims, targetStore } = requireManagedEkidInfrastructure()
  const target = targetStore.getTarget(args.sshTargetId)
  if (!target) {
    return refuse('unverifiable', 'ekid_migration_target_not_found', 'The SSH host is gone.')
  }
  const store = targetStore.getEkidMigrationSource()
  const censusHost = args.censusHost
  const source = createSshRelayMigrationSource({
    userDataPath,
    store,
    claims,
    target,
    censusHost: censusHost ? () => censusHost(target) : null,
    isBridgedPaneLease: args.isBridgedPaneLease
  })
  const existing = source.resolveFence()
  if (existing.state === 'fenced') {
    return existing.cutover
  }
  const stale = existing.state === 'stale-journal' ? existing.cutover : null
  if (stale && !(await isRegistered(userDataPath, stale.destinationEnvironmentId))) {
    removeEkidMigrationJournalsForDestination(
      userDataPath,
      target.id,
      stale.destinationEnvironmentId
    )
  }
  const converted = (await listEnvironments(userDataPath)).some(
    (environment) => getEkidSshDeployment(environment)?.sshTargetId === target.id
  )
  if (converted) {
    return refuse(
      'live',
      'ekid_migration_already_managed',
      'EpsilonKit already runs on this SSH host.'
    )
  }
  // Source fencing rechecks leases after acquisition.
  const terminalProof = await source.assessTerminals()
  if (terminalProof.verdict === 'live' || terminalProof.verdict === 'unverifiable') {
    return refuse(terminalProof.verdict, 'ekid_migration_terminals', terminalProof.reason)
  }
  source.retireProvenExitedTerminals(terminalProof)
  await args.releaseDirectSession?.(target.id)
  const result = await runTargetLifecycle(target.id, () =>
    source.acquireFence({
      destinationEnvironmentId: randomUUID(),
      destinationName: args.name,
      terminalProof,
      now: args.now,
      signal: args.signal
    })
  )
  if (result.outcome === 'fenced') {
    return result.cutover
  }
  if (result.blockers?.length) {
    // Surface blocked state in logs because connect shows only the summary reason.
    console.warn(
      '[ssh] Conversion refused by:',
      JSON.stringify(
        result.blockers.map((blocker) =>
          'dependencies' in blocker
            ? { code: blocker.code, dependencies: blocker.dependencies }
            : { code: blocker.code }
        )
      )
    )
  }
  const leavable =
    result.blockers &&
    onlyLeavableEkidMigrationBlockers(result.blockers) &&
    !target.managedServerLeaveBehind
  const canLeaveBehind =
    leavable &&
    leaveBehindClearsEkidMigrationBlockers(
      store,
      target.id,
      terminalProof.verdict === 'bridged' ? terminalProof.bridgedPtyIds : [],
      args.isBridgedPaneLease
    )
  if (leavable && terminalProof.verdict !== 'exited' && !canLeaveBehind) {
    // Leaving tabs behind would strand terminals still served by the legacy bridge.
    return refuse(
      result.verdict,
      result.code,
      `${result.reason} ${EKID_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON}`
    )
  }
  return {
    ...refuse(result.verdict, result.code, result.reason),
    // Preview confirmation to avoid offering an export the confirmed path would refuse.
    ...(canLeaveBehind ? { canLeaveBehind: true } : {})
  }
}

function requireJournaledCutover(
  userDataPath: string,
  fenced: EkidMigrationSourceCutover
): EkidMigrationSourceCutover {
  const journaled = findEkidMigrationSourceCutoverForTarget(userDataPath, fenced.sshTargetId)
  if (journaled?.migrationId !== fenced.migrationId) {
    throw new Error('ekid_migration_source_fence_lost')
  }
  return journaled
}

async function isRegistered(userDataPath: string, environmentId: string): Promise<boolean> {
  return (await listEnvironments(userDataPath)).some(
    (environment) => environment.id === environmentId
  )
}

function refuse(
  verdict: 'live' | 'unverifiable',
  code: string,
  reason: string
): Extract<EkidManagedConversionResult, { outcome: 'refused' }> {
  return { outcome: 'refused', verdict, code, reason }
}
