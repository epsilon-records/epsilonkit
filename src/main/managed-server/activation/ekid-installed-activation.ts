/** Journal durably before mutation so interrupted deploys can finish or recover. Release the fence only once the host is provably settled on one slot. */
import { describeEkidLaunchCheck, EkidLaunchBlockedError } from './ekid-launch-blocked'
import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { EkidDeployOptions, EkidDeployResult } from '../install/ekid-remote-deploy'
import { withActivatedVersion } from './ekid-activation-record'
import {
  readEkidActivationRecord,
  writeEkidActivationRecord
} from './ekid-activation-record-store'
import { launchAndJudgeEkidSlot } from './ekid-candidate-launch-verdict'
import { recountLostInProcessCount } from './ekid-update-plan'
import {
  asksCandidateForLiveDaemons,
  awaitsCandidateDaemonProbe,
  censusForLockedRecord,
  countedLockedRecord,
  ekidUpdatePlanner,
  type EkidUpdatePlan
} from './ekid-activation-census'
import { runFencedStop } from './ekid-fenced-stop'
import { EKID_LOG_FILENAME } from '../install/ekid-remote-host-support'
import {
  EKID_SNAPSHOT_SPACE_INSUFFICIENT_CODE,
  ekidSnapshotRoomRefusal
} from '../host-state/ekid-snapshot-room'
import { ekidSnapshotDirName } from '../host-state/ekid-state-snapshot'
import { captureEkidActivationSnapshot } from './ekid-activation-snapshot-capture'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { computeLocalEkidBuildHash } from '../install/ekid-local-build-hash'
import { preflightEkidCandidate } from './ekid-candidate-preflight'
import type { EkidActivationLockControl } from './ekid-activation-lock'
import type { EkidActivateTransaction } from './ekid-activation-transaction'
import {
  createEkidActivationTransaction,
  withEkidActivationCandidateReady,
  withEkidActivationIncumbentStopped,
  withEkidActivationSnapshot
} from './ekid-activation-transaction-transitions'
import { writeEkidActivationTransaction } from './ekid-activation-transaction-store'
import { execEkidRemoteOr, withoutAbortSignal } from '../install/ekid-remote-runtime-control'
import {
  initialEkidActivationAdmissionCommand,
  parseInitialEkidActivationAdmission
} from './ekid-initial-activation-admission'
import { ekidSlotDir, type EkidSlotIdentity } from './ekid-recovery-slot'
import {
  resolveTransactionIncumbent,
  restartAfterSnapshotFailure,
  restoreAfterRejectedCandidate,
  stopTransactionIncumbent
} from './ekid-transaction-incumbent'
import { withEkidLogTail } from '../install/ekid-remote-log-tail'
import { ekidCandidateLaunchFailureCode } from '../../ekid/diagnostics/ekid-host-unavailable'
import { errorMessage } from '../../../shared/errors/error-message'

type Outcome = Extract<EkidDeployResult, { outcome: 'installed-not-activated' }>

export const EKID_ACTIVATION_POLICY_REFUSED_CODE = 'ekid_activation_policy_refused'

export async function activateInstalledEkid(
  options: EkidDeployOptions & { localEkidDir: string },
  fullVersion: string,
  remoteDir: string,
  lock: EkidActivationLockControl
): Promise<EkidDeployResult> {
  const now = options.now ?? ((): Date => new Date())
  const notActivated = (
    code: string,
    reason: string,
    extra: { startCheckFailed?: true; forceable?: true; liveTerminals?: number } = {}
  ): Outcome => ({ outcome: 'installed-not-activated', fullVersion, code, reason, ...extra })
  const deferred = (defer: Extract<EkidUpdatePlan, { action: 'defer' }>): Outcome =>
    notActivated(defer.code, defer.reason, {
      ...(defer.forceable ? { forceable: true as const } : {}),
      ...(defer.liveTerminals !== undefined ? { liveTerminals: defer.liveTerminals } : {})
    })
  const record = await readEkidActivationRecord(options)
  const planFor = ekidUpdatePlanner(record, fullVersion, options.force)
  const census = censusForLockedRecord(options, record)
  let plan = planFor(census)
  if (plan.action === 'noop') {
    return { outcome: 'already-active', fullVersion }
  }
  const refusal = options.admitRecord?.(record, fullVersion)
  if (refusal) {
    return notActivated(EKID_ACTIVATION_POLICY_REFUSED_CODE, refusal)
  }
  // Read the candidate's identity before any stop: a bundle without the Node launcher
  // (e.g. a standalone Bun build) must refuse here, while the incumbent still serves.
  let candidateBuildHash: string
  try {
    candidateBuildHash = computeLocalEkidBuildHash(options.localEkidDir)
  } catch (error) {
    return notActivated(
      'ekid_candidate_identity_unreadable',
      `The ${fullVersion} bundle at ${options.localEkidDir} has no readable launcher to prove ` +
        `which build a launch serves: ${errorMessage(error)} Nothing was stopped.`,
      { startCheckFailed: true }
    )
  }
  const asksCandidate = asksCandidateForLiveDaemons(census, options.force)
  if (plan.action === 'defer' && !awaitsCandidateDaemonProbe(census, plan, asksCandidate)) {
    return deferred(plan)
  }
  const preflight = await preflightEkidCandidate(
    { ...options, remoteInstallDir: remoteDir, fullVersion },
    asksCandidate
  )
  if ('failure' in preflight) {
    return notActivated(preflight.code, preflight.failure, { startCheckFailed: true })
  }
  const { hostDaemonProtocols } = preflight
  plan = planFor(census, hostDaemonProtocols)
  if (plan.action === 'defer') {
    return deferred(plan)
  }

  // Proven not running and unstartable (#52171): it is never relaunched here, so its hash is not needed.
  let leaveStopped = census.incumbentStopped === true
  let incumbent: EkidSlotIdentity | null = null
  if (record.active) {
    const resolved = await resolveTransactionIncumbent(options, record.active, leaveStopped)
    if ('unverified' in resolved) {
      return notActivated(
        'ekid_incumbent_identity_unverifiable',
        `The active ekid ${record.active} build identity could not be verified before ` +
          `stopping it: ${resolved.unverified} Nothing was stopped.`
      )
    }
    incumbent = resolved
  } else {
    const admission = parseInitialEkidActivationAdmission(
      await execEkidRemoteOr(
        options,
        initialEkidActivationAdmissionCommand(
          options.host,
          options.userDataDir,
          remoteDir,
          options.nodePath
        )
      )
    )
    if (admission.decision === 'defer') {
      return notActivated(admission.code, admission.reason)
    }
  }

  // Scan snapshot room before recount so slow scans cannot outdate stop admission.
  const roomless = await ekidSnapshotRoomRefusal(options, record, fullVersion)
  if (roomless) {
    return notActivated(EKID_SNAPSHOT_SPACE_INSUFFICIENT_CODE, roomless)
  }

  const startedAt = now()
  let transaction: EkidActivateTransaction = createEkidActivationTransaction({
    transactionId: randomUUID(),
    candidateVersion: fullVersion,
    appVersion: options.appVersion,
    recordBefore: record,
    snapshotDirName: ekidSnapshotDirName(fullVersion, startedAt.getTime()),
    now: startedAt
  })
  const beginMutating = (): void => {
    lock.retainOnError()
    // After mutation starts, cancellation would strand a stopped host; finish or roll back.
    options = withoutAbortSignal(options)
  }
  if (incumbent) {
    // Recount immediately before stop; the initial census may predate a long upload.
    const fenced = await runFencedStop({
      recountCensus: () =>
        countedLockedRecord(options, record)
          ? options.recountCensus()
          : Promise.reject(new Error('not the incumbent this update counted')),
      releaseIncumbentAdmission: options.releaseIncumbentAdmission,
      now: () => now().getTime(),
      refuse: (recounted) => {
        const plan =
          recountLostInProcessCount(census, recounted) ?? planFor(recounted, hostDaemonProtocols)
        return plan.action === 'defer' ? deferred(plan) : null
      },
      prepare: () => writeEkidActivationTransaction(options, transaction),
      stale: () =>
        notActivated(
          'ekid_update_terminal_census_unavailable',
          'The terminal count went stale before the current server could be stopped, so nothing ' +
            'was stopped. EpsilonKit will try the update again.'
        ),
      stop: () => {
        beginMutating()
        // A stop that signalled a live process proves the incumbent was serving after all.
        return stopTransactionIncumbent(
          options,
          incumbent,
          lock,
          () => {
            leaveStopped = false
          },
          remoteDir
        )
      },
      stopMayHaveBeenSent: (unstopped) => unstopped === null || unstopped.stopMayBeUnderway
    })
    if ('refused' in fenced) {
      return fenced.refused
    }
    if (fenced.stopped) {
      return notActivated(
        'ekid_outgoing_stop_incomplete',
        `${fenced.stopped.reason} No snapshot was taken and the candidate was not started. EpsilonKit ` +
          'requires matching runtime readiness before signaling an incumbent and confirmed exit ' +
          'before snapshotting.'
      )
    }
  } else {
    await writeEkidActivationTransaction(options, transaction)
    beginMutating()
  }
  transaction = withEkidActivationIncumbentStopped(transaction, now())
  await writeEkidActivationTransaction(options, transaction)

  const captured = await captureEkidActivationSnapshot(options, transaction, record)
  if (captured.state === 'failed') {
    const { reason } = captured
    const restarted = incumbent
      ? ` The incumbent was stopped before snapshotting; ${await restartAfterSnapshotFailure(options, incumbent, lock, leaveStopped)}`
      : ''
    throw new Error(
      `Could not snapshot ${options.userDataDir} before activating ${fullVersion}` +
        `${reason ? `: ${reason}` : ''}. EpsilonKit's persisted state carries no schema version, so ` +
        'without a snapshot a rollback has no way back. Refusing to activate. Fix what stops ' +
        `the copy (often a full disk or quota on ${ekidRemoteBaseDir(options.host, options.remoteHome)}), ` +
        `then reconnect.${restarted}`
    )
  }
  const { snapshot } = captured
  transaction = withEkidActivationSnapshot(transaction, captured.state, now())
  await writeEkidActivationTransaction(options, transaction)

  const { verdict, launchError, launchOwnership, launchSpawnedPid } = await launchAndJudgeEkidSlot(
    options,
    {
      remoteInstallDir: remoteDir,
      fullVersion,
      buildHash: candidateBuildHash
    }
  )
  if (verdict.decision === 'reject') {
    const [code, reason] =
      launchError === undefined
        ? [verdict.code, verdict.reason]
        : [
            ekidCandidateLaunchFailureCode(launchError),
            // A guard refusal says which check refused; its connect-again advice is for launches.
            launchError instanceof EkidLaunchBlockedError
              ? `The candidate did not start because ${describeEkidLaunchCheck(launchError.reason)} (launch check ${launchError.reason}).`
              : `The candidate failed while starting: ${errorMessage(launchError)}`
          ]
    const restored = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: ekidSlotDir(options, transaction.candidateVersion),
      launchedVersion: transaction.candidateVersion,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: transaction.snapshot,
      leaveIncumbentStopped: leaveStopped,
      launchOwnership,
      launchSpawnedPid
    })
    const located =
      `${reason} Candidate stderr is at ` +
      `${joinRemotePath(options.host, remoteDir, EKID_LOG_FILENAME)}. ${restored}`
    return notActivated(code, await withEkidLogTail(options, remoteDir, located), {
      startCheckFailed: true
    })
  }

  const recordAfter = withActivatedVersion(record, fullVersion, snapshot, now(), options.appVersion)
  transaction = withEkidActivationCandidateReady(transaction, recordAfter, now())
  await writeEkidActivationTransaction(options, transaction)
  await writeEkidActivationRecord(options, recordAfter)
  return { outcome: 'installed-and-activated', fullVersion, verdict }
}
