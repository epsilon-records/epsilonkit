// Target claims preserve environment identity so interrupted deploys resume the same registration.
import { ekidRecoveryRefusalError } from '../activation/ekid-launch-blocked'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { randomUUID } from 'node:crypto'
import { assertRuntimeEnvironmentNotReconciling } from '../../../shared/remote-runtime/host-catalog/runtime-environment-reconciliation-record'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { addManagedEkidEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-ekid-store'
import {
  getEkidSshDeployment,
  redactRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  EKID_MANAGED_REMOTE_PORT,
  type EkidManagedDeferral,
  type EkidManagedDeployResult
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { getManagedEkidFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-ekid-ssh-owner'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import { materializeEkidArtifact } from '../../ekid/artifact-slots/ekid-artifact-materializer'
import {
  closeEkidManagedTunnel,
  ensureEkidManagedTunnel,
  startEkidManagedTunnel
} from './ekid-managed-tunnel'
import { recoverInterruptedEkidActivation } from '../activation/ekid-activation-recovery'
import { wakeAlreadyActiveEkid } from './ekid-already-active-wake'
import { readEkidActivationRecord } from '../activation/ekid-activation-record-store'
import { resolveEkidRemoteContext, type EkidRemoteContext } from '../install/ekid-remote-context'
import { deployEkid } from '../install/ekid-remote-deploy'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import {
  adoptRunningEkidVersion,
  type EkidRunningAdoption
} from '../activation/ekid-running-version-adoption'
import { readLocalFullVersion } from '../install/remote-versioned-install'

import { EKID_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/ekid-installed-activation'
import { pruneManagedEkidVersions } from './ekid-managed-version-gc'
import { tunneledEkidPairingCode } from './ekid-tunneled-pairing'
import { resolveEkidMigrationFence } from '../../ssh/migration-source/ekid-migration-source-fence'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { findCollidingEnvironmentName } from '../../../shared/remote-runtime/host-catalog/runtime-environment-name-collision'
import { deployedEkidTunnelChecks } from './ekid-managed-tunnel-identity'
import {
  isForceableEkidDeferral,
  managedEkidDeployPolicy,
  managedEkidSlot,
  probeManagedEkidReadiness,
  requireManagedEkidInfrastructure
} from './ekid-managed-runtime-context'

export async function createManagedEkidEnvironment(
  userDataPath: string,
  args: {
    name: string
    sshTargetId: string
    force?: boolean
    signal?: AbortSignal
    migration?: boolean
  }
): Promise<EkidManagedDeployResult> {
  return runTargetLifecycle(args.sshTargetId, async () => {
    const { connectionManager, targetStore, claims } = requireManagedEkidInfrastructure()
    const environmentId =
      getManagedEkidFenceEnvironmentId(targetStore.getTarget(args.sshTargetId)) ?? randomUUID()
    // Duplicate/name checks before an add: a crash-zeroed list (#18766) must read as empty here.
    const environments = await listEnvironments(userDataPath, { recoverBlankStore: true })
    const registered = environments.find((entry) => entry.id === environmentId)
    if (registered) {
      assertRuntimeEnvironmentNotReconciling(registered)
      if (getEkidSshDeployment(registered)?.sshTargetId !== args.sshTargetId) {
        throw new Error('The SSH target is owned by a server that is not deployed on it.')
      }
    }
    const namesake = findCollidingEnvironmentName(
      environments.filter((entry) => entry.id !== environmentId),
      args.name
    )
    if (namesake) {
      throw new Error(`A server named "${namesake.name}" already exists.`)
    }
    const current = targetStore.getTarget(args.sshTargetId)
    if (args.migration) {
      assertMigrationFence(userDataPath, current, environmentId, args.name)
    }
    const claimed = claims.claim(args.sshTargetId, environmentId, {
      ...(args.migration ? {} : { deployName: args.name }),
      ownerRecorded:
        Boolean(args.migration) || Boolean(current?.ekidProvisioning) || Boolean(registered)
    })
    await claims.flush(args.signal)
    const targetGeneration = claimed.generation
    if (targetGeneration === undefined) {
      throw new Error(
        'The SSH registration for this host’s EpsilonKit server has no durable generation.'
      )
    }
    if (registered && getEkidSshDeployment(registered)?.sshTargetGeneration !== targetGeneration) {
      throw new Error(
        'The saved EpsilonKit server for this host has a stale SSH target generation.'
      )
    }
    let environmentRegistered = false
    try {
      const connection = await connectionManager.connect(claimed)
      let context = await resolveEkidRemoteContext(claimed, connection, args.signal)
      const slot = managedEkidSlot(context, EKID_MANAGED_REMOTE_PORT, args.signal)
      const recovery = await recoverInterruptedEkidActivation(slot)
      if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
        // A guard refusal keeps its verdict, so a lasting one ends the retry ladder.
        throw ekidRecoveryRefusalError(recovery)
      }
      if (recovery.outcome === 'recovered') {
        context = { ...context, activationRecord: await readEkidActivationRecord(slot) }
      }
      if (registered) {
        environmentRegistered = true
        const current = await ensureEkidManagedTunnel(userDataPath, registered.id)
        const activeVersion = context.activationRecord.active
        if (!activeVersion) {
          throw new Error('This host’s EpsilonKit server has no active runtime version.')
        }
        return {
          outcome: 'already-current',
          environment: redactRuntimeEnvironment(current),
          activeVersion
        }
      }
      const localEkidDir = await materializeEkidArtifact(context.serverTarget, {
        signal: args.signal
      })
      // Adopt before upload: only the paired incumbent can count terminals; redeploy would defer.
      const localVersion = readLocalFullVersion(localEkidDir)
      const adopted = args.force
        ? null
        : await adoptRunningEkidVersion(slot, context.activationRecord, localVersion)
      const { active } = context.activationRecord
      if (!adopted && !args.force && active && active !== localVersion) {
        // Wake may observe a peer's changed record; census admission must use that same record.
        context = { ...context, activationRecord: await readEkidActivationRecord(slot) }
      }
      const serving: DeployedEkid | EkidManagedDeferral =
        adopted ?? (await deployOwnEkid(context, { ...slot, conn: connection }, localEkidDir, args))
      if ('outcome' in serving) {
        return serving
      }
      // Read the bound port: the preferred port may belong to another host process.
      const tunnel = deployedEkidTunnelChecks(serving.readiness, serving.reprobe)
      const localPort = await startEkidManagedTunnel(
        environmentId,
        claimed,
        connection,
        tunnel.remotePort,
        { ...tunnel, preferredPort: EKID_MANAGED_REMOTE_PORT }
      )
      const environment = await addManagedEkidEnvironment(userDataPath, {
        id: environmentId,
        name: args.name,
        pairingCode: tunneledEkidPairingCode(tunnel.readiness(), localPort),
        ekidDeployment: {
          sshTargetId: claimed.id,
          sshTargetGeneration: targetGeneration,
          localPort,
          remotePort: EKID_MANAGED_REMOTE_PORT
        }
      })
      environmentRegistered = true
      return {
        outcome: serving.created ? 'created' : 'already-current',
        environment: redactRuntimeEnvironment(environment),
        activeVersion: serving.version
      }
    } finally {
      if (!environmentRegistered) {
        await closeEkidManagedTunnel(environmentId).catch(() => undefined)
      }
    }
  })
}

type DeployedEkid = EkidRunningAdoption & { created?: true }

async function deployOwnEkid(
  context: EkidRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedEkidSlot>,
  localEkidDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedEkid | EkidManagedDeferral> {
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this deploy.
  const hold = await holdWslForSshUpgrade(context, args.signal)
  try {
    return await deployHeldEkid(context, slot, localEkidDir, args)
  } finally {
    hold?.release()
  }
}

async function deployHeldEkid(
  context: EkidRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedEkidSlot>,
  localEkidDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedEkid | EkidManagedDeferral> {
  const appVersion = getAppEnvironment().getVersion()
  const deployResult = await deployEkid({
    ...slot,
    localEkidDir,
    target: context.serverTarget,
    ...managedEkidDeployPolicy(context, appVersion, args.force ? 'force' : 'connect'),
    force: args.force,
    appVersion
  })
  if (deployResult.outcome === 'installed-not-activated') {
    return {
      outcome: 'deferred',
      candidateVersion: deployResult.fullVersion,
      code: deployResult.code,
      reason: deployResult.reason,
      ...(deployResult.liveTerminals !== undefined
        ? { liveTerminals: deployResult.liveTerminals }
        : {}),
      forceable:
        isForceableEkidDeferral(deployResult) ||
        deployResult.code === EKID_ACTIVATION_POLICY_REFUSED_CODE
    }
  }
  if (deployResult.outcome === 'already-active') {
    await wakeAlreadyActiveEkid(slot)
  }
  const reprobe = () =>
    probeManagedEkidReadiness(context, localEkidDir, deployResult.fullVersion, args.signal)
  const readiness = await reprobe()
  await pruneManagedEkidVersions({
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployResult.fullVersion,
    readiness
  })
  return {
    version: deployResult.fullVersion,
    readiness,
    reprobe,
    ...(deployResult.outcome === 'already-active' ? {} : { created: true as const })
  }
}

function assertMigrationFence(
  userDataPath: string,
  target: SshTarget | undefined,
  environmentId: string,
  name: string
): void {
  const fence = target ? resolveEkidMigrationFence(userDataPath, target) : null
  if (
    fence?.state !== 'fenced' ||
    fence.cutover.destinationEnvironmentId !== environmentId ||
    fence.cutover.destinationName !== name
  ) {
    throw new Error('ekid_migration_fence_required')
  }
}
