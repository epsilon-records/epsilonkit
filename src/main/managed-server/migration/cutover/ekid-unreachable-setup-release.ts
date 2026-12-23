/** Release conversion setups stranded before staging by refused SSH forwarding. Stop any activated slot, unregister, then use undeployed-fence release; source rows remain intact for retry. */
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { removeManagedEkidEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-ekid-store'
import { findEkidMigrationSourceCutoverForTarget } from '../../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import { releaseUndeployedMigrationFence } from '../../../ssh/migration-source/ekid-migration-source-fence'
import { closeEkidManagedTunnel } from '../../lifecycle/ekid-managed-tunnel'
import type { SshTargetEkidClaims } from '../../../ssh/targets/ssh-target-ekid-claims'
import { withEkidActivationLock } from '../../activation/ekid-activation-lock'
import { withDeactivatedVersionCommitted } from '../../activation/ekid-activation-record'
import {
  readEkidActivationRecord,
  writeEkidActivationRecord
} from '../../activation/ekid-activation-record-store'
import { managedEkidSlot } from '../../lifecycle/ekid-managed-runtime-context'
import { resolveEkidRemoteContext } from '../../install/ekid-remote-context'
import { ekidStopFreedTheHost } from '../../install/ekid-remote-process-control'
import { ekidSlotDir, stopEkidSlot } from '../../activation/ekid-recovery-slot'

import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../../ssh/targets/ssh-target-registry'
import { errorMessage } from '../../../../shared/errors/error-message'

export async function releaseUnreachableEkidSetup(args: {
  userDataPath: string
  claims: SshTargetEkidClaims
  targetId: string
  signal?: AbortSignal
}): Promise<void> {
  const cutover = findEkidMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Staged/committed destinations require their own evidence before release.
  if (cutover?.phase !== 'source-fenced') {
    return
  }
  const environmentId = cutover.destinationEnvironmentId
  await closeEkidManagedTunnel(environmentId).catch(() => undefined)
  await stopStrandedEkid(args.targetId, args.signal).catch((error: unknown) => {
    console.warn(`[ekid] Could not stop the unreachable setup's server: ${errorMessage(error)}`)
  })
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  // Unregister first so an interrupted release leaves a recoverable undeployed fence.
  if (await isRegistered(environmentId)) {
    await removeManagedEkidEnvironment(args.userDataPath, environmentId)
  }
  await releaseUndeployedMigrationFence({
    userDataPath: args.userDataPath,
    claims: args.claims,
    targetId: args.targetId,
    isDestinationRegistered: isRegistered,
    signal: args.signal
  })
}

/** Clear active only after proven slot exit; daemon terminals may outlive it. */
async function stopStrandedEkid(targetId: string, signal?: AbortSignal): Promise<void> {
  const target = getSshTargetRegistryStore()?.getTarget(targetId)
  const connectionManager = getSshConnectionManager()
  if (!target || !connectionManager) {
    return
  }
  const context = await resolveEkidRemoteContext(
    target,
    await connectionManager.connect(target),
    signal
  )
  if (!context.activationRecord.active) {
    return
  }
  // Port is irrelevant because this recovery never launches a slot.
  const slot = managedEkidSlot(context, 0, signal)
  await withEkidActivationLock(
    slot,
    async () => {
      const record = await readEkidActivationRecord(slot)
      if (!record.active) {
        return
      }
      const stopped = await stopEkidSlot(slot, ekidSlotDir(slot, record.active), false)
      if (ekidStopFreedTheHost(stopped)) {
        await writeEkidActivationRecord(slot, withDeactivatedVersionCommitted(record))
      }
    },
    () => undefined
  )
}
