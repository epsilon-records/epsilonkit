import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  EkidManagedDeployResult,
  EkidManagedPastLiveTerminals
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'

import { materializeEkidArtifact } from '../../ekid/artifact-slots/ekid-artifact-materializer'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import { wakeAlreadyActiveEkid } from './ekid-already-active-wake'
import {
  clearManagedEkidUpdateDeferral,
  recordManagedEkidUpdateDeferral
} from './ekid-managed-update-deferrals'

import {
  isForceableEkidDeferral,
  managedEkidSlot,
  probeManagedEkidReadiness,
  resolveLinkedEkidContext
} from './ekid-managed-runtime-context'

import type { requireManagedEkidEnvironment } from './ekid-managed-runtime-context'

import type { EkidRemoteContext } from '../install/ekid-remote-context'
import { deployEkid } from '../install/ekid-remote-deploy'
import type { EkidDeployOptions } from '../install/ekid-remote-deploy'
import type { EkidUpdateForce } from '../activation/ekid-update-plan'
import { EKID_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/ekid-installed-activation'
import {
  pruneManagedEkidVersions,
  pruneSupersededEkidCandidates
} from './ekid-managed-version-gc'

import { clearEkidUpdateFailedThisLaunch } from './ekid-managed-update-failure-memory'
import {
  admitConfirmedIncumbent,
  admitEkidRecordForIntent,
  managedEkidUpdateForce
} from './ekid-managed-update-decision'
import { collectManagedTerminalCensus } from './ekid-terminal-census-client'
import { updateTerminalCounts } from '../activation/ekid-fenced-stop'
import { refreshMaintainedEkidPairing } from './ekid-maintenance-pairing-refresh'
import type { LifecycleArgs } from './ekid-managed-lifecycle'
import { withManagedEkidLifecycle, followLaunchedServerPort } from './ekid-managed-lifecycle'

export async function updateManagedEkidEnvironment(
  userDataPath: string,
  args: LifecycleArgs & {
    force?: boolean
    pastLiveTerminals?: EkidManagedPastLiveTerminals
    endInProcessTerminals?: boolean
  }
): Promise<EkidManagedDeployResult> {
  const { pastLiveTerminals } = args
  // Update anyway keeps Update's version admission even if a caller also passed force.
  const intent = args.force && !pastLiveTerminals ? 'force' : 'update'
  return await withManagedEkidLifecycle(userDataPath, args.selector, async (managed) => {
    const admitIntent = admitEkidRecordForIntent(intent, getAppEnvironment().getVersion())
    // Checked under the host fence: another desktop may have activated a build since the confirm.
    const admitRecord: NonNullable<EkidDeployOptions['admitRecord']> = pastLiveTerminals
      ? admitConfirmedIncumbent(admitIntent, pastLiveTerminals.incumbentVersion)
      : admitIntent
    // A confirmed uncounted census needs full force, which still requires proof no daemon is running.
    const force = managedEkidUpdateForce(args)
    const result = await runManagedEkidUpdate(
      userDataPath,
      managed,
      await resolveLinkedEkidContext(managed.environment, managed.deployment, args.signal),
      { signal: args.signal, force, admitRecord }
    )
    // A completed manual update clears automatic failure suppression; deferred attempts do not.
    if (result.outcome !== 'deferred') {
      clearEkidUpdateFailedThisLaunch({ kind: 'ssh', id: managed.deployment.sshTargetId })
    }
    return result
  })
}

export async function runManagedEkidUpdate(
  userDataPath: string,
  { environment, deployment }: Awaited<ReturnType<typeof requireManagedEkidEnvironment>>,
  context: EkidRemoteContext,
  args: {
    force?: EkidUpdateForce
    signal?: AbortSignal
    localEkidDir?: string
    admitRecord?: EkidDeployOptions['admitRecord']
  }
): Promise<EkidManagedDeployResult> {
  const { signal } = args
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this update.
  const hold = await holdWslForSshUpgrade(context, signal)
  try {
    signal?.throwIfAborted()
    const { countFirst, ...recount } = updateTerminalCounts((options) =>
      collectManagedTerminalCensus(
        userDataPath,
        environment,
        context.activationRecord,
        undefined,
        options
      )
    )
    const census = await countFirst()
    const localEkidDir =
      args.localEkidDir ?? (await materializeEkidArtifact(context.serverTarget, { signal }))
    const slot = managedEkidSlot(context, deployment.remotePort, signal)
    const result = await deployEkid({
      ...slot,
      localEkidDir,
      target: context.serverTarget,
      census,
      ...recount,
      censusRecord: context.activationRecord,
      force: args.force,
      appVersion: getAppEnvironment().getVersion(),
      ...(args.admitRecord ? { admitRecord: args.admitRecord } : {})
    })
    if (result.outcome === 'installed-not-activated') {
      const deferral = {
        outcome: 'deferred' as const,
        candidateVersion: result.fullVersion,
        code: result.code,
        reason: result.reason,
        ...(result.liveTerminals !== undefined ? { liveTerminals: result.liveTerminals } : {}),
        // Force may override policy deferrals, including a newer host build.
        forceable:
          isForceableEkidDeferral(result) || result.code === EKID_ACTIVATION_POLICY_REFUSED_CODE
      }
      // Policy refusal is final for this host, not a transient update to retry.
      if (result.code !== EKID_ACTIVATION_POLICY_REFUSED_CODE) {
        recordManagedEkidUpdateDeferral(environment.id, deferral, context.activationRecord)
      }
      await pruneSupersededEkidCandidates(slot, context.serverTarget, result.fullVersion)
      return deferral
    }
    clearManagedEkidUpdateDeferral(environment.id)
    const alreadyActive = result.outcome === 'already-active'
    const managed = { environmentId: environment.id, hostLabel: context.target.label }
    const started = alreadyActive && (await wakeAlreadyActiveEkid(slot, managed))
    const readiness = await probeManagedEkidReadiness(
      context,
      localEkidDir,
      result.fullVersion,
      signal
    )
    await pruneManagedEkidVersions({
      slot,
      serverTarget: context.serverTarget,
      activeVersion: result.fullVersion,
      readiness
    })
    const updated = await refreshMaintainedEkidPairing(userDataPath, environment.id, readiness)
    if (started || result.outcome !== 'already-active') {
      await followLaunchedServerPort(userDataPath, environment.id)
    }
    return {
      outcome: result.outcome === 'already-active' ? 'already-current' : 'updated',
      environment: redactRuntimeEnvironment(updated),
      activeVersion: result.fullVersion
    }
  } finally {
    hold?.release()
  }
}
