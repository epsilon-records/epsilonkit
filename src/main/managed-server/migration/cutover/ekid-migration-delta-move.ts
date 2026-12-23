/** Journal only additions made after conversion to the same server; retain the full journal chain and source rows. Stage conflicts leave the changed mark and source intact; uncertain outcomes keep the journal for resume. */
import {
  EKID_MIGRATION_SOURCE_CUTOVER_VERSION,
  type EkidMigrationSourceCutover
} from '../../../../shared/ekid-migration/ekid-migration-source-cutover'
import type { EkidDeltaMoveResult } from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { recordManagedEkidMigration } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-ekid-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import {
  abortEkidMigrationCutover,
  commitEkidMigrationDestination,
  type EkidMigrationCutoverContext,
  type EkidMigrationDestinationCatalog
} from './ekid-migration-cutover-coordinator'
import {
  findEkidMigrationSourceCutoverForTarget,
  listEkidMigrationCutoverChainForTarget,
  removeEkidMigrationSourceCutover,
  writeEkidMigrationSourceCutover
} from '../../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import {
  committedEkidMigrationChain,
  ekidDeltaSourceStore,
  planEkidDeltaMove,
  unfinishedEkidDelta,
  type EkidDeltaMovePlan
} from './ekid-migration-delta-plan'
import { assertEkidMigrationRequestFits } from '../catalog/ekid-migration-request-budget'
import { retainEkidMigrationSource } from '../../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-source-retention'
import {
  assessEkidMigrationTerminals,
  type EkidMigrationTerminalVerdict,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from '../../../ssh/migration-source/ekid-migration-terminal-gate'
import {
  currentEkidSourceFingerprint,
  ekidCatalogFingerprint,
  unmovedEkidSourceRows,
  withKeptEkidSourceRows
} from '../../../persistence/migrating-ekid-catalog/retained-source/ekid-retained-source'
import { collectEkidMigrationSourceCatalog } from '../../../persistence/migrating-ekid-catalog/source/catalog/ekid-source-catalog'
import type { SshTargetEkidClaims } from '../../../ssh/targets/ssh-target-ekid-claims'
import { ekidMigrationRefusalReason } from './ekid-migration-refusal-reason'
import { errorMessage } from '../../../../shared/errors/error-message'

type EkidDeltaMoveArgs = {
  userDataPath: string
  store: Store
  claims: SshTargetEkidClaims
  target: SshTarget
  environment: KnownRuntimeEnvironment
  /** Build the destination after opening its tunnel: re-pairing during open can replace commit credentials. */
  connectDestination: () => Promise<EkidMigrationDestinationCatalog>
  /** Host census proves exit or identifies terminals preserved by the legacy bridge. */
  censusHost?: CensusHostRelayTerminals | null
  /** Serialize journal-through-commit with all other lifecycle changes to this host. */
  runTargetLifecycle: <T>(targetId: string, operation: () => Promise<T>) => Promise<T>
  now?: () => Date
}

export async function runEkidDeltaMove(args: EkidDeltaMoveArgs): Promise<EkidDeltaMoveResult> {
  const { userDataPath, store, target } = args
  const now = args.now ?? (() => new Date())
  const plan = planEkidDeltaMove(userDataPath, store, target, { now })
  // Capture baseline with the manifest before awaiting so both describe the same source.
  const planned = currentEkidSourceFingerprint(store, target)
  if (!plan.resumes && plan.added.length === 0) {
    return refuse('ekid_delta_nothing_new', 'An older build added nothing new to move.')
  }
  if (plan.blockers.length > 0) {
    return {
      ...refuse('ekid_migration_preflight_blocked', ekidMigrationRefusalReason(plan.blockers)),
      blockers: plan.blockers
    }
  }
  if (!plan.resumes) {
    // Reject before journaling or an unsendable delta could pin the fence permanently.
    assertEkidMigrationRequestFits({ manifest: plan.manifest })
  }
  const terminals = await assessEkidMigrationTerminals(store, target.id, args.censusHost)
  if (terminals.verdict !== 'exited' && terminals.verdict !== 'bridged') {
    return refuse('ekid_migration_terminals', terminals.reason)
  }
  const settled: SettledTerminals = terminals
  retireProvenExitedLeases(store, target.id, terminals)
  return args.runTargetLifecycle(target.id, async () => {
    // Another move may have journaled or finished while waiting for the lifecycle lock.
    const changedAt = store.getSshTarget(target.id)?.ekidFence?.sourceChangedAt
    const head = findEkidMigrationSourceCutoverForTarget(userDataPath, target.id)
    if (!changedAt || head?.migrationId !== (plan.resumes ?? plan.head).migrationId) {
      return refuse('ekid_delta_superseded', 'Another move of this host ran first.')
    }
    // Source remains writable before fencing; edits during census must not silently become the manifest's baseline.
    if (!plan.resumes && planned !== currentEkidSourceFingerprint(store, target)) {
      return refuse(
        'ekid_delta_source_changed',
        'This host changed while the move was starting. Try the move again.'
      )
    }
    const cutover = plan.resumes ?? journalDelta(args, plan, planned, settled, now)
    return commitDelta(args, plan, cutover, changedAt, now)
  })
}

type SettledTerminals = Extract<EkidMigrationTerminalVerdict, { verdict: 'exited' | 'bridged' }>

function journalDelta(
  args: EkidDeltaMoveArgs,
  plan: EkidDeltaMovePlan,
  planned: string,
  terminals: SettledTerminals,
  now: () => Date
): EkidMigrationSourceCutover {
  const timestamp = now().toISOString()
  const cutover: EkidMigrationSourceCutover = {
    version: EKID_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: plan.manifest.migrationId,
    phase: 'source-fenced',
    startedAt: timestamp,
    updatedAt: timestamp,
    destinationEnvironmentId: plan.environmentId,
    destinationName: plan.head.destinationName,
    sshTargetId: args.target.id,
    sshTargetGeneration: plan.head.sshTargetGeneration,
    manifestSha256: plan.manifest.manifestSha256,
    provenPtyIds: terminals.verdict === 'exited' ? terminals.provenPtyIds : [],
    // COMPAT(legacy-relay-bridge): a move leaves relay terminals running for the bridge too.
    ...(terminals.verdict === 'bridged' ? { bridgedPtyIds: terminals.bridgedPtyIds } : {}),
    supersedesMigrationId: plan.head.migrationId,
    // Retained rows must match the whole source captured with this manifest.
    sourceBaselineFingerprint: planned,
    manifest: plan.manifest
  }
  writeEkidMigrationSourceCutover(args.userDataPath, cutover)
  return cutover
}

async function commitDelta(
  args: EkidDeltaMoveArgs,
  plan: EkidDeltaMovePlan,
  cutover: EkidMigrationSourceCutover,
  changedAt: string,
  now: () => Date
): Promise<EkidDeltaMoveResult> {
  const { userDataPath, store, target } = args
  // Clear the changed mark and freeze source for the move.
  store.updateSshTarget(target.id, { ekidFence: { environmentId: plan.environmentId } })
  await args.claims.flush()
  // Record before any new/resumed commit so rollback cannot cross the migration.
  await recordManagedEkidMigration(userDataPath, plan.environmentId, now().toISOString())
  let destination: EkidMigrationDestinationCatalog
  try {
    destination = await args.connectDestination()
  } catch (error) {
    // No request reached the server; keep the journal for later resume.
    await restoreChangedMark(args, cutover, changedAt)
    throw error
  }
  const context: EkidMigrationCutoverContext = {
    userDataPath,
    store: plan.source,
    freshSource: () => ekidDeltaSourceStore(store, target, plan.moved, cutover.manifest),
    claims: args.claims,
    destination,
    now
  }
  try {
    const committed = await commitEkidMigrationDestination(context, cutover.migrationId)
    if (committed.phase !== 'destination-committed' && committed.phase !== 'source-retired') {
      throw new Error(`ekid_migration_commit_not_proven:${committed.phase}`)
    }
  } catch (error) {
    const released = await releaseUncommittedDelta(args, context, cutover, changedAt)
    if (released === 'released') {
      return refuse('ekid_delta_refused_by_server', errorMessage(error))
    }
    if (released === 'kept') {
      throw error
    }
  }
  await retainEkidMigrationSource(userDataPath, cutover.migrationId, store, now)
  return { outcome: 'moved', migrationId: cutover.migrationId }
}

/** Release only on proven destination absence; otherwise retain journal for resume. Restore the host's changed mark either way. */
async function releaseUncommittedDelta(
  args: EkidDeltaMoveArgs,
  context: EkidMigrationCutoverContext,
  cutover: EkidMigrationSourceCutover,
  changedAt: string
): Promise<'released' | 'committed' | 'kept'> {
  const restoreMark = (): Promise<void> => restoreChangedMark(args, cutover, changedAt)
  try {
    const result = await abortEkidMigrationCutover(context, cutover.migrationId, async () => {
      // Restore the mark first so a crash during journal removal leaves a resumable marked host.
      await restoreMark()
      removeEkidMigrationSourceCutover(args.userDataPath, cutover.migrationId)
    })
    return result.outcome === 'released' ? 'released' : 'committed'
  } catch {
    await restoreMark()
    return 'kept'
  }
}

async function restoreChangedMark(
  args: Pick<EkidDeltaMoveArgs, 'store' | 'claims'>,
  cutover: EkidMigrationSourceCutover,
  changedAt: string
): Promise<void> {
  args.store.updateSshTarget(cutover.sshTargetId, {
    ekidFence: { environmentId: cutover.destinationEnvironmentId, sourceChangedAt: changedAt }
  })
  await args.claims.flush()
}

/** Keep older-build changes only in retained profile rows. */
export async function keepEkidServerVersion(args: {
  userDataPath: string
  store: Store
  claims: SshTargetEkidClaims
  target: SshTarget
}): Promise<void> {
  const environmentId = args.target.ekidFence?.environmentId
  const chain = listEkidMigrationCutoverChainForTarget(args.userDataPath, args.target.id)
  if (unfinishedEkidDelta(chain)) {
    // Unfinished moves may already have copied rows; only commit/abort can decide.
    throw new Error('ekid_delta_move_unfinished')
  }
  const head = committedEkidMigrationChain(chain).at(-1)
  if (!environmentId || !args.target.ekidFence?.sourceChangedAt || !head) {
    throw new Error('ekid_delta_not_changed')
  }
  const current = collectEkidMigrationSourceCatalog(args.store, args.target)
  const unmoved = unmovedEkidSourceRows(current, committedEkidMigrationChain(chain))
  writeEkidMigrationSourceCutover(args.userDataPath, {
    ...withKeptEkidSourceRows(head, unmoved),
    // Explicit reconcile accepts the current retained source as the new baseline.
    sourceBaselineFingerprint: ekidCatalogFingerprint(current)
  })
  args.store.updateSshTarget(args.target.id, { ekidFence: { environmentId } })
  await args.claims.flush()
}

function refuse(
  code: string,
  reason: string
): Extract<EkidDeltaMoveResult, { outcome: 'refused' }> {
  return { outcome: 'refused', code, reason }
}
