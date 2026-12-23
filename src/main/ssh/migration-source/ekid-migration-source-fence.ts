/** Persist journal, fence, then profile flush before remote calls. Crashes may leave a non-authoritative stale journal; a fence without a journal requires destination evidence before release. */
import { randomUUID } from 'node:crypto'
import { getManagedEkidFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-ekid-ssh-owner'
import type { EkidMigrationBlocker } from '../../../shared/ekid-migration/ekid-migration-preflight'
import {
  EKID_MIGRATION_SOURCE_CUTOVER_VERSION,
  type EkidMigrationSourceCutover
} from '../../../shared/ekid-migration/ekid-migration-source-cutover'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { assertEkidMigrationRequestFits } from '../../managed-server/migration/catalog/ekid-migration-request-budget'
import { createEkidMigrationManifest } from '../../persistence/migrating-ekid-catalog/source/catalog/ekid-migration-manifest-export'
import {
  findEkidMigrationSourceCutoverForTarget,
  removeEkidMigrationSourceCutover,
  writeEkidMigrationSourceCutover
} from '../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import {
  confirmEkidMigrationTerminalsUnderFence,
  type EkidMigrationTerminalVerdict
} from './ekid-migration-terminal-gate'
import type { SshTargetEkidClaims } from '../targets/ssh-target-ekid-claims'
import {
  isBlockingEkidMigrationBlocker,
  preflightEkidMigrationExport,
  type EkidMigrationPreflightStore
} from '../targets/ssh-target-ekid-preflight'
import { ekidMigrationRefusalReason } from '../../managed-server/migration/cutover/ekid-migration-refusal-reason'
import {
  preservesEkidMigrationBridgedPanes,
  type EkidMigrationPaneLeasePredicate
} from './ekid-migration-bridged-panes'

export const EKID_MIGRATION_LEAVE_BEHIND_TERMINALS = 'ekid_migration_leave_behind_terminals'
export const EKID_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON =
  'Move anyway needs every terminal on this host closed first, and EpsilonKit could not confirm they all exited. Close them, or end them on the host, then connect again.'

export type EkidMigrationFenceState =
  | { state: 'none' }
  | { state: 'fenced'; cutover: EkidMigrationSourceCutover }
  /** Empty-host deploys record provisioning intent instead of a migration journal. */
  | { state: 'owned-by-deploy'; environmentId: string }
  /** Unexplained ownership requires recovery, never automatic release. */
  | { state: 'fenced-unverifiable'; environmentId: string }
  /** Stale journals grant no staging authority. */
  | { state: 'stale-journal'; cutover: EkidMigrationSourceCutover }

/** Throws when the journal cannot be read: an unreadable record keeps the host fenced. */
export function resolveEkidMigrationFence(
  userDataPath: string,
  target: SshTarget
): EkidMigrationFenceState {
  const cutover = findEkidMigrationSourceCutoverForTarget(userDataPath, target.id)
  const ownerEnvironmentId = getManagedEkidFenceEnvironmentId(target)
  if (cutover) {
    return ownerEnvironmentId === cutover.destinationEnvironmentId &&
      target.generation === cutover.sshTargetGeneration
      ? { state: 'fenced', cutover }
      : { state: 'stale-journal', cutover }
  }
  if (!ownerEnvironmentId) {
    return { state: 'none' }
  }
  return target.ekidProvisioning
    ? { state: 'owned-by-deploy', environmentId: ownerEnvironmentId }
    : { state: 'fenced-unverifiable', environmentId: ownerEnvironmentId }
}

export type EkidMigrationFenceResult =
  | { outcome: 'fenced'; cutover: EkidMigrationSourceCutover; resumed: boolean }
  | {
      outcome: 'refused'
      verdict: 'live' | 'unverifiable'
      code: string
      reason: string
      blockers?: EkidMigrationBlocker[]
    }

export async function fenceEkidMigrationSource(args: {
  userDataPath: string
  store: EkidMigrationPreflightStore
  claims: SshTargetEkidClaims
  targetId: string
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: EkidMigrationTerminalVerdict
  isBridgedPaneLease?: EkidMigrationPaneLeasePredicate
  now?: () => Date
  signal?: AbortSignal
}): Promise<EkidMigrationFenceResult> {
  const target = args.store.getSshTarget(args.targetId)
  if (!target) {
    return refuse('unverifiable', 'ekid_migration_target_not_found', 'The SSH host is gone.')
  }
  const existing = resolveEkidMigrationFence(args.userDataPath, target)
  if (existing.state === 'fenced') {
    return existing.cutover.destinationEnvironmentId === args.destinationEnvironmentId
      ? { outcome: 'fenced', cutover: existing.cutover, resumed: true }
      : refuse('live', 'ekid_migration_in_progress', 'Another migration holds this SSH host.')
  }
  if (existing.state !== 'none') {
    return refuse(
      'unverifiable',
      `ekid_migration_${existing.state.replaceAll('-', '_')}`,
      fenceStateReason(existing)
    )
  }
  const proof = args.terminalProof
  if (proof.verdict !== 'exited' && proof.verdict !== 'bridged') {
    return refuse(proof.verdict, 'ekid_migration_terminals', proof.reason)
  }
  const preflight = preflightEkidMigrationExport(
    args.store,
    target.id,
    undefined,
    proof.verdict === 'bridged' ? proof.bridgedPtyIds : []
  )
  if (!preflight.claimable) {
    return {
      ...refuse(
        // Only a proven blocker reads live; one that is merely unanswered stays unverifiable.
        preflight.blockers
          .filter(isBlockingEkidMigrationBlocker)
          .every((blocker) => blocker.category === 'live-or-unverifiable')
          ? 'unverifiable'
          : 'live',
        'ekid_migration_preflight_blocked',
        ekidMigrationRefusalReason(preflight.blockers)
      ),
      blockers: preflight.blockers
    }
  }
  const generation = args.claims.ensureGeneration(target.id)
  const now = (args.now ?? (() => new Date()))().toISOString()
  const manifest = createEkidMigrationManifest(
    args.store,
    { ...target, generation },
    { migrationId: randomUUID(), destinationEnvironmentId: args.destinationEnvironmentId }
  )
  if (
    proof.verdict === 'bridged' &&
    target.managedServerLeaveBehind &&
    !preservesEkidMigrationBridgedPanes(
      manifest.payload,
      args.store.getSshRemotePtyLeases(target.id),
      proof.bridgedPtyIds,
      args.isBridgedPaneLease
    )
  ) {
    return refuse(
      proof.relayVerdict,
      EKID_MIGRATION_LEAVE_BEHIND_TERMINALS,
      EKID_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON
    )
  }
  // Reject before journaling so an unsendable manifest cannot pin the fence.
  assertEkidMigrationRequestFits({ manifest })
  const cutover: EkidMigrationSourceCutover = {
    version: EKID_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: manifest.migrationId,
    phase: 'source-fenced',
    startedAt: now,
    updatedAt: now,
    destinationEnvironmentId: args.destinationEnvironmentId,
    destinationName: args.destinationName,
    sshTargetId: target.id,
    sshTargetGeneration: generation,
    manifestSha256: manifest.manifestSha256,
    provenPtyIds: proof.verdict === 'exited' ? proof.provenPtyIds : [],
    ...(proof.verdict === 'bridged' ? { bridgedPtyIds: proof.bridgedPtyIds } : {}),
    // Capture before commit; this journaled export is the evidence of what the destination receives.
    manifest
  }
  writeEkidMigrationSourceCutover(args.userDataPath, cutover)
  args.claims.fenceForMigration(target.id, args.destinationEnvironmentId, generation)
  await args.claims.flush(args.signal)
  // Recheck under fence for terminals started after the original proof.
  const underFence = confirmEkidMigrationTerminalsUnderFence(
    args.store,
    target.id,
    args.terminalProof
  )
  if (underFence.verdict !== 'exited' && underFence.verdict !== 'bridged') {
    await releaseUnstagedFence(args, cutover)
    return refuse(underFence.verdict, 'ekid_migration_terminals', underFence.reason)
  }
  return { outcome: 'fenced', cutover, resumed: false }
}

type FenceReleaseArgs = { userDataPath: string; claims: SshTargetEkidClaims; signal?: AbortSignal }

async function releaseUnstagedFence(
  args: FenceReleaseArgs,
  cutover: EkidMigrationSourceCutover
): Promise<void> {
  if (cutover.phase !== 'source-fenced') {
    throw new Error('ekid_migration_fence_release_after_stage')
  }
  await releaseEkidMigrationFence(args, cutover)
}

/** Drop owner before journal so an interrupted release leaves a harmless stale journal, never unexplained ownership. */
export async function releaseEkidMigrationFence(
  args: FenceReleaseArgs,
  cutover: EkidMigrationSourceCutover
): Promise<void> {
  args.claims.release(cutover.sshTargetId, cutover.destinationEnvironmentId)
  await args.claims.flush(args.signal)
  removeEkidMigrationSourceCutover(args.userDataPath, cutover.migrationId)
}

/** Unregistered destinations could stage nothing; registered destinations must prove durable abort instead. */
export async function releaseUndeployedMigrationFence(args: {
  userDataPath: string
  claims: SshTargetEkidClaims
  targetId: string
  isDestinationRegistered: (environmentId: string) => boolean | Promise<boolean>
  signal?: AbortSignal
}): Promise<'released' | 'none'> {
  const cutover = findEkidMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  if (!cutover) {
    return 'none'
  }
  if (await args.isDestinationRegistered(cutover.destinationEnvironmentId)) {
    throw new Error('ekid_migration_destination_registered')
  }
  await releaseUnstagedFence(args, cutover)
  return 'released'
}

function fenceStateReason(state: EkidMigrationFenceState): string {
  switch (state.state) {
    case 'owned-by-deploy':
      return 'EpsilonKit already runs on this SSH host.'
    case 'fenced-unverifiable':
      return 'This SSH host is held for a migration whose record is missing. Recover it from this host’s EpsilonKit server first.'
    case 'stale-journal':
      return 'A migration record names this SSH host but its fence is gone. Resolve that migration first.'
    case 'fenced':
    case 'none':
      return 'This SSH host is not in a state a migration can start from.'
  }
}

function refuse(
  verdict: 'live' | 'unverifiable',
  code: string,
  reason: string
): Extract<EkidMigrationFenceResult, { outcome: 'refused' }> {
  return { outcome: 'refused', verdict, code, reason }
}
