import {
  planManagedEkidAutoUpdate,
  type ManagedEkidAutoUpdateSkip
} from './ekid-managed-update-decision'
import { EkidCrashLoopError } from './ekid-managed-crash-loop'
import { materializeEkidArtifact } from '../../ekid/artifact-slots/ekid-artifact-materializer'
import {
  EkidArtifactsUnavailableError,
  EkidHostUnsupportedError
} from '../../ekid/diagnostics/ekid-host-unavailable'
import { findIncompleteManagedEkidMigration } from './ekid-managed-migration-status'
import { EKID_ACTIVATION_FENCE_BUSY_CODE } from '../activation/ekid-activation-fence-hold'
import { resolveLinkedEkidContext } from './ekid-managed-runtime-context'
import { runManagedEkidUpdate } from './ekid-runtime-maintenance'
import { withManagedEkidLifecycle } from './ekid-managed-lifecycle'
import type { EkidUpdateDeferCode } from '../activation/ekid-update-plan'
import { readLocalFullVersion } from '../install/remote-versioned-install'

export type ManagedEkidAutoUpdateOutcome =
  | { outcome: 'skipped'; reason: ManagedEkidAutoUpdateSkip }
  | { outcome: 'updated'; activeVersion: string }
  | { outcome: 'deferred'; code: string; reason: string }
  /** Candidate rejection or update failure; consult host state before assuming the incumbent serves. */
  | { outcome: 'failed'; reason: string }

const WAITING_CODES: ReadonlySet<string> = new Set<
  EkidUpdateDeferCode | typeof EKID_ACTIVATION_FENCE_BUSY_CODE
>([
  EKID_ACTIVATION_FENCE_BUSY_CODE,
  'ekid_update_terminals_running',
  'ekid_update_terminal_census_unavailable',
  'ekid_update_strands_live_terminals',
  'ekid_update_daemon_protocol_unverifiable',
  'ekid_update_ends_in_process_terminals',
  'ekid_update_chats_running',
  'ekid_update_chats_uncounted'
])

/** Temporary deferrals retry on later connects; interrupted activations require recovery. */
export function isWaitingEkidUpdateDeferral(code: string): boolean {
  return WAITING_CODES.has(code)
}

export async function autoUpdateManagedEkidEnvironment(
  userDataPath: string,
  args: {
    environmentId: string
    appVersion: string
    /** Read under the lifecycle lock to observe prior overlapping attempts. */
    failedBefore: () => boolean
    onUpdating: () => void
  }
): Promise<ManagedEkidAutoUpdateOutcome> {
  return await withManagedEkidLifecycle(userDataPath, args.environmentId, async (managed) => {
    // Restarting during migration would race cutover staging.
    if (findIncompleteManagedEkidMigration(userDataPath, managed.environment.id)) {
      return { outcome: 'skipped', reason: 'migrating' }
    }
    const context = await resolveLinkedEkidContext(managed.environment, managed.deployment)
    const candidateVersion = await bundledManagedEkidVersion(context.serverTarget)
    const plan = planManagedEkidAutoUpdate({
      record: context.activationRecord,
      candidateVersion,
      appVersion: args.appVersion,
      failedBefore: args.failedBefore()
    })
    if (plan.action === 'skip') {
      return { outcome: 'skipped', reason: plan.reason }
    }
    args.onUpdating()
    let lockedSkip: ManagedEkidAutoUpdateSkip | null = null
    try {
      const result = await runManagedEkidUpdate(userDataPath, managed, context, {
        // Another desktop may activate or stop a newer build during upload; recheck under the fence.
        admitRecord: (record) => {
          const locked = planManagedEkidAutoUpdate({
            record,
            candidateVersion,
            appVersion: args.appVersion,
            failedBefore: false
          })
          if (locked.action === 'update') {
            return null
          }
          lockedSkip = locked.reason
          return `Auto-update skipped under the host fence: ${locked.reason}.`
        }
      })
      if (lockedSkip) {
        return { outcome: 'skipped', reason: lockedSkip }
      }
      if (result.outcome !== 'deferred') {
        return { outcome: 'updated', activeVersion: result.activeVersion }
      }
      return isWaitingEkidUpdateDeferral(result.code)
        ? { outcome: 'deferred', code: result.code, reason: result.reason }
        : { outcome: 'failed', reason: result.reason }
    } catch (error) {
      // The host already runs this build; the brake's reason shows on its server status instead.
      if (error instanceof EkidCrashLoopError) {
        return { outcome: 'skipped', reason: 'current' }
      }
      return { outcome: 'failed', reason: error instanceof Error ? error.message : String(error) }
    }
  })
}

type EkidTarget = Parameters<typeof materializeEkidArtifact>[0]

// Packaged templates cannot change during this session; avoid repeated hashing.
const bundledVersions = new Map<EkidTarget, Promise<string | null>>()

/** This build's ekid version for `target`; null when the build bundles none for it. */
export function bundledManagedEkidVersion(target: EkidTarget): Promise<string | null> {
  let version = bundledVersions.get(target)
  if (!version) {
    version = materializeEkidArtifact(target).then(readLocalFullVersion, (error: unknown) => {
      if (
        error instanceof EkidHostUnsupportedError ||
        error instanceof EkidArtifactsUnavailableError
      ) {
        return null
      }
      throw error
    })
    // A transient local failure must not stick for the session.
    version.catch(() => bundledVersions.delete(target))
    bundledVersions.set(target, version)
  }
  return version
}
