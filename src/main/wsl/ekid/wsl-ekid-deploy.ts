import {
  endEkidLaunchBlockStreaksOn,
  ekidRecoveryRefusalError
} from '../../managed-server/activation/ekid-launch-blocked'
import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { WslEkidLaunch, WslEkidDeployOptions } from './wsl-ekid-launch-contract'
/** D1/D2b/D8 reuse SSH installation, activation journals/fences and admission over wsl.exe. C5 pairs through the reported loopback port. */
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { EKID_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import type { ServeReadiness } from '../../server/serve-readiness'
import { recoverInterruptedEkidActivation } from '../../managed-server/activation/ekid-activation-recovery'
import { readEkidActivationRecord } from '../../managed-server/activation/ekid-activation-record-store'
import { materializeEkidArtifact } from '../../ekid/artifact-slots/ekid-artifact-materializer'
import type { EkidHostTransport } from '../../managed-server/install/ekid-host-transport'
import { ekidBoundPort } from '../../managed-server/lifecycle/ekid-managed-bound-port'
import { managedEkidSlot } from '../../managed-server/lifecycle/ekid-managed-runtime-context'
import { isWaitingEkidUpdateDeferral } from '../../managed-server/lifecycle/ekid-managed-auto-update'
import { clearEkidUpdateFailedThisLaunch } from '../../managed-server/lifecycle/ekid-managed-update-failure-memory'
import type { EkidUpdateIntent } from '../../managed-server/lifecycle/ekid-managed-update-decision'
import type { EkidActivationRecord } from '../../managed-server/activation/ekid-activation-record'
import { errorMessage } from '../../../shared/errors/error-message'
import { pruneWslEkidVersionsUntilClean } from './wsl-ekid-version-gc-memo'
import { pruneSupersededEkidCandidates } from '../../managed-server/lifecycle/ekid-managed-version-gc'
import { wakeAlreadyActiveEkid } from '../../managed-server/lifecycle/ekid-already-active-wake'
import { EkidActiveReadinessError } from '../../managed-server/activation/ekid-active-readiness'
import { WslDistroNotRunningError } from './wsl-ekid-connection-errors'
import { refuseUninstalled } from './wsl-ekid-install-refusal'
import {
  deployEkid,
  type EkidDeployOptions
} from '../../managed-server/install/ekid-remote-deploy'
import { isWslMoveUnderwayOnHost } from '../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves'
import { readLocalFullVersion } from '../../managed-server/install/remote-versioned-install'
import { createWslDistroHolder } from '../discovery/wsl-distro-holder'

import { defaultWslEkidEnvironmentId, wslEkidHostTarget } from './wsl-ekid-environment-id'
import { readWslDistroRegistryIdShared } from '../discovery/wsl-distro-registry-id'
import type { WslEkidHostTarget } from './wsl-ekid-host-target'
import { createWslEkidHostTransport } from './wsl-ekid-host-transport'
import { holdWslDistroWithContext } from './wsl-ekid-held-context'
import { deployWslEkidWithOneFence } from './wsl-ekid-one-fence-deploy'
import { removeFailedFreshWslEkidInstall } from './wsl-ekid-failed-install-removal'
import {
  probeWslActiveEkid,
  readWslEkidPid,
  type WslEkidLaunchMode
} from './wsl-ekid-active-probe'
import { relaunchAsWslHost } from './wsl-ekid-host-relaunch'
import { wslEkidConnectStateHints } from './wsl-ekid-connect-state-snapshot'
import { readWslEkidIncumbent, type WslEkidIncumbent } from './wsl-ekid-incumbent'
import { adoptUnrecordedWslEkid } from './wsl-ekid-instance-adoption'
import {
  admitWslEkidLaunch,
  readRestoredWslEkidRecord,
  recordWslEkidUpdateFailure,
  wslEkidDeferredUpdate,
  wslEkidDeferralFailure,
  wslEkidDeployPolicy
} from './wsl-ekid-update-admission'
import { withOwnBuildLaunchEnv } from './wsl-ekid-own-build-launch-env'
import { WSL_NODE_RUNTIME_DOWNLOAD_BUDGET } from '../execution/wsl-node-runtime-download-budget'

/** Until the persisted deployment record (C7) assigns one, the environment is keyed per distro. */
export { defaultWslEkidEnvironmentId }
const userDataPath = (): string => getAppEnvironment().getPath('userData')

export async function deployAndLaunchWslEkid(
  distro: string,
  options: WslEkidDeployOptions = {}
): Promise<WslEkidLaunch> {
  const name = distro.trim()
  if (!name) {
    throw new Error('A WSL distro name is required')
  }
  const target = wslEkidHostTarget(name, options)
  const conn = options.createTransport?.(target) ?? createWslEkidHostTransport({ target })
  try {
    return await launchOverTransport(name, target, conn, options)
  } finally {
    conn.dispose?.()
  }
}

async function launchOverTransport(
  name: string,
  target: WslEkidHostTarget,
  transport: EkidHostTransport,
  options: WslEkidDeployOptions
): Promise<WslEkidLaunch> {
  const { signal } = options
  let ownBuildVersion: string | null = null
  // Set by the serving probe; readyLaunch reads the pid itself for any other version.
  let probed: { fullVersion: string; pid: number | null } | null = null
  const conn = withOwnBuildLaunchEnv(transport, () => ownBuildVersion)
  // Acquire a holder before launch or WSL can idle-stop ekid's distro.
  const holder = options.holder ?? createWslDistroHolder({ userDataPath: userDataPath() })
  // Read GUID alongside deploy; failure leaves the record without one.
  const distroId = (options.readRegistryId ?? readWslDistroRegistryIdShared)(name).catch(() => null)
  // No starting-distro stage: the Add boots a cold distro and says so before this; holding one never boots it.
  const first = await holdWslDistroWithContext(name, target, conn, holder, options)
  const { connectState, launchIdentity } = first
  let context = first.context
  const hints = wslEkidConnectStateHints(connectState, context.activationRecord)
  const slot = managedEkidSlot(context, EKID_MANAGED_REMOTE_PORT, signal)
  const recovery = await recoverInterruptedEkidActivation(slot, connectState ?? undefined)
  if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
    // A guard refusal keeps its verdict, so a lasting one ends the retry ladder.
    throw ekidRecoveryRefusalError(recovery)
  }
  if (recovery.outcome === 'recovered') {
    context = { ...context, activationRecord: await readEkidActivationRecord(slot) }
  }
  // Adopt unrecorded ekid before deploy/wake or its instance lock blocks launch.
  const adoption = await adoptUnrecordedWslEkid(
    slot,
    context.activationRecord,
    undefined,
    hints.instanceLock(context.activationRecord)
  )
  if (adoption.outcome === 'adopted') {
    context = { ...context, activationRecord: adoption.record }
  }
  await refuseUninstalled(name, options, holder, launchIdentity, context)
  options.onStage?.('installing-server')
  const localEkidDir = await materializeEkidArtifact(context.serverTarget, {
    signal,
    trustVerificationRecord: true,
    ...(options.templateDir ? { templateDir: options.templateDir } : {})
  })
  const appVersion = getAppEnvironment().getVersion()
  const candidateVersion = readLocalFullVersion(localEkidDir)
  ownBuildVersion = candidateVersion
  const failureHost = { kind: 'wsl', id: target.id } as const
  const intent = options.intent ?? 'connect'
  const admit = (record: EkidActivationRecord, admitIntent: EkidUpdateIntent) =>
    admitWslEkidLaunch(
      {
        slot,
        record,
        candidateVersion,
        appVersion,
        host: failureHost,
        intent: admitIntent,
        moveRunning: isWslMoveUnderwayOnHost(userDataPath(), name)
      },
      name,
      readyLaunch
    )
  const admitted = await admit(context.activationRecord, intent)
  if ('outcome' in admitted) {
    return admitted
  }
  context = { ...context, activationRecord: admitted }
  const incumbentVersion = context.activationRecord.active
  // Only version changes need incumbent census; same-version connects deploy as no-ops.
  const incumbent: WslEkidIncumbent | null =
    incumbentVersion && incumbentVersion !== candidateVersion
      ? await (options.readIncumbent ?? readWslEkidIncumbent)({
          context,
          slot,
          paired: options.pairedOffer ?? null,
          candidateVersion
        })
      : null
  const deployOnce = (extra: Partial<EkidDeployOptions>) =>
    deployEkid({
      ...slot,
      conn,
      localEkidDir,
      target: context.serverTarget,
      ...wslEkidDeployPolicy(context, appVersion, intent, options.pastLiveTerminals),
      ...(incumbent
        ? {
            census: incumbent.census,
            recountCensus: incumbent.recount,
            releaseIncumbentAdmission: incumbent.releaseAdmission
          }
        : {}),
      appVersion,
      recordedNodeRuntimeProbe: true,
      localWslHost: true,
      nodeRuntimeDownload: WSL_NODE_RUNTIME_DOWNLOAD_BUDGET,
      onInstallLockWait: options.onInstallLockWait,
      ...extra
    }).catch((error: unknown) => {
      if (!signal?.aborted) {
        recordWslEkidUpdateFailure(failureHost, incumbentVersion, {
          code: 'ekid_update_failed',
          reason: errorMessage(error)
        })
      }
      throw error
    })
  const { deployed, woken } = await deployWslEkidWithOneFence(
    slot,
    deployOnce,
    hints.deployPreRead(context.activationRecord)
  )
  if (deployed.outcome === 'installed-not-activated') {
    await removeFailedFreshWslEkidInstall(slot, deployed)
    const failure = wslEkidDeferralFailure(deployed)
    recordWslEkidUpdateFailure(failureHost, incumbentVersion, failure)
    const restored =
      incumbentVersion && failure ? await readRestoredWslEkidRecord(slot, incumbentVersion) : null
    if (restored) {
      // After rollback proof, serve the restored incumbent on this connect too.
      const retried = await admit(restored, 'connect')
      if ('outcome' in retried) {
        return retried
      }
    }
    const deferredUpdate = await wslEkidDeferredUpdate(slot, deployed, appVersion, {
      version: incumbentVersion,
      census: incumbent?.census
    })
    // Live-terminal deferrals keep the incumbent serving until Update/Force.
    if (
      incumbentVersion &&
      incumbent?.readiness &&
      isWaitingEkidUpdateDeferral(deployed.code) &&
      // Another client may have activated since census; refuse stale incumbent assumptions.
      (await readEkidActivationRecord(slot)).active === incumbentVersion
    ) {
      const serving = {
        fullVersion: incumbentVersion,
        readiness: incumbent.readiness
      }
      await pruneSupersededEkidCandidates(slot, context.serverTarget, deployed.fullVersion)
      return { ...(await readyLaunch(serving)), deferredUpdate }
    }
    const launchBlocked = incumbent?.launchBlocked
    return {
      outcome: 'deferred',
      distro: name,
      ...deferredUpdate,
      ...(launchBlocked ? { launchBlocked } : {})
    }
  }
  clearEkidUpdateFailedThisLaunch(failureHost)
  options.onStage?.('connecting')
  // A holder, not a let: control flow would not see the probe closure set it.
  const launch: { mode: WslEkidLaunchMode } = { mode: 'unknown' }
  const probe = async () => {
    const answer = await probeWslActiveEkid(context, localEkidDir, deployed.fullVersion, signal)
    probed = { fullVersion: deployed.fullVersion, pid: answer.pid }
    launch.mode = answer.launch
    return answer.readiness
  }
  let notWslHost: WslHostDeferredUpdate | null = null
  let readiness: ServeReadiness
  if (deployed.outcome === 'already-active') {
    // A stopped distro ended the active slot with it; the one-fence deploy already woke it.
    await (woken ? null : wakeAlreadyActiveEkid(slot))
    // Why once more: on a distro still booting, the ekid the wake saw serving can exit before
    // the probe; that is a stopped slot to start, not a failed connect.
    readiness = await probe().catch(async (error: unknown) => {
      if (!(error instanceof EkidActiveReadinessError) || error.verdict !== 'exited') {
        throw error
      }
      // A `wsl --shutdown` during a no-boot connect must not be undone by this second wake.
      if (options.requireRunning && !(await options.requireRunning())) {
        throw new WslDistroNotRunningError(name)
      }
      await wakeAlreadyActiveEkid(slot)
      return probe()
    })
    // Started without the WSL host marker (#43632): restart it as one when no terminal or chat runs.
    if (launch.mode === 'other') {
      const relaunch = await relaunchAsWslHost({
        environmentId: target.id,
        context,
        slot,
        fullVersion: deployed.fullVersion,
        paired: options.pairedOffer ?? null,
        moveRunning: isWslMoveUnderwayOnHost(userDataPath(), name),
        readIncumbent: options.readIncumbent,
        reprobe: async () => ({ readiness: await probe(), launch: launch.mode })
      })
      if (!relaunch.ready) {
        return { outcome: 'deferred', distro: name, ...relaunch.deferredUpdate }
      }
      readiness = relaunch.readiness ?? readiness
      notWslHost = relaunch.deferredUpdate
    }
  } else {
    readiness = await probe()
  }
  await pruneWslEkidVersionsUntilClean(target.id, {
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployed.fullVersion,
    readiness
  })
  const ready = await readyLaunch({ fullVersion: deployed.fullVersion, readiness })
  return notWslHost ? { ...ready, deferredUpdate: notWslHost } : ready

  async function readyLaunch(serving: {
    fullVersion: string
    readiness: ServeReadiness
  }): Promise<Extract<WslEkidLaunch, { outcome: 'ready' }>> {
    // Every ready connect ends here, adopted or already serving included: the host serves.
    endEkidLaunchBlockStreaksOn(transport)
    // The serving probe already read it; an admission that serves an incumbent did not.
    const pid =
      probed?.fullVersion === serving.fullVersion
        ? probed.pid
        : await readWslEkidPid(context, serving.fullVersion, signal)
    return {
      outcome: 'ready',
      distro: name,
      distroId: await distroId,
      port: ekidBoundPort(serving.readiness) ?? EKID_MANAGED_REMOTE_PORT,
      fullVersion: serving.fullVersion,
      pid,
      readiness: serving.readiness,
      ...launchIdentity,
      ...(adoption.outcome === 'adopted'
        ? { adoptedInstance: { version: adoption.version, pid: adoption.pid } }
        : {})
    }
  }
}
