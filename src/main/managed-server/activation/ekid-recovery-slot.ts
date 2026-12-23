/** Only positive host evidence proves slot exit. Unanswered probes stay unverifiable and never authorize starting a second slot. */
import type { ServeReadiness } from '../../server/serve-readiness'
import type { EkidActivationExpectation } from './ekid-activation-gate'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { EKID_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import { readRemoteEkidBuildHash } from '../install/ekid-remote-build-hash'
import {
  launchEkidSlotAndAwaitReadiness,
  EkidActiveReadinessError,
  EkidLaunchReadinessError,
  probeActiveEkidReadiness
} from './ekid-active-readiness'
import {
  ekidLivenessProbeCommand,
  ekidLivenessProvenExited,
  parseEkidLiveness,
  type EkidLiveness
} from '../install/ekid-remote-launch'
import {
  parseEkidStopOutcome,
  stopEkidCommand,
  type EkidStopOutcome
} from '../install/ekid-remote-process-control'
import {
  execEkidRemote,
  type EkidRemoteExecTarget
} from '../install/ekid-remote-runtime-control'
import { ekidActivationTransactionRoot } from './ekid-activation-transaction'
import { heldDataRootOwnerFromEkidLog } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-startup-failure'
import {
  initialEkidActivationAdmissionCommand,
  parseInitialEkidActivationAdmission,
  type EkidInitialActivationAdmission
} from './ekid-initial-activation-admission'

export const EKID_SLOT_STOP_WAIT_SECONDS = 20

export type EkidSlotOptions = EkidRemoteExecTarget & {
  remoteHome: string
  /** Host Node for legacy slots only; a slot's own runtime marker wins. */
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  readinessTimeoutMs?: number
  sleep?: (ms: number) => Promise<void>
}

export type EkidSlotIdentity = { version: string; remoteDir: string; buildHash: string }

function expectation(identity: EkidSlotIdentity): EkidActivationExpectation {
  return { buildHash: identity.buildHash, fullVersion: identity.version }
}

export function ekidSlotDir(options: EkidSlotOptions, version: string): string {
  return computeRemoteInstallDir(EKID_INSTALL_MODEL, options.remoteHome, version)
}

/** Hash installed bytes so readiness must prove the same build. */
export async function resolveEkidSlotIdentity(
  options: EkidSlotOptions,
  version: string
): Promise<EkidSlotIdentity> {
  const remoteDir = ekidSlotDir(options, version)
  return { version, remoteDir, buildHash: await readRemoteEkidBuildHash(options, remoteDir) }
}

export async function launchEkidSlot(
  options: EkidSlotOptions,
  identity: EkidSlotIdentity
): Promise<ServeReadiness> {
  try {
    return await launchEkidSlotAndAwaitReadiness(
      options,
      {
        remoteInstallDir: identity.remoteDir,
        nodePath: options.nodePath,
        fullVersion: identity.version,
        userDataDir: options.userDataDir,
        bindHost: options.bindHost,
        port: options.port,
        // Every SSH launch is client-managed, so every one may idle out and be woken on connect.
        activationRoot: ekidActivationTransactionRoot(options.host, options.remoteHome)
      },
      expectation(identity)
    )
  } catch (error) {
    throw await withHeldDataRootCode(options, identity, error)
  }
}

/** Proves the slot serves, starting it only on proven exit. */
export async function ensureEkidSlotServing(
  options: EkidSlotOptions,
  identity: EkidSlotIdentity
): Promise<ServeReadiness> {
  const liveness = parseEkidLiveness(
    await execEkidRemote(options, ekidLivenessProbeCommand(options.host, identity.remoteDir))
  )
  if (liveness === 'LIVE') {
    return probeActiveEkidReadiness(
      { ...options, remoteInstallDir: identity.remoteDir },
      expectation(identity)
    )
  }
  if (!ekidLivenessProvenExited(liveness)) {
    throw new EkidActiveReadinessError(
      'unverifiable',
      `ekid ${identity.version} process state is unverifiable.`
    )
  }
  return await launchEkidSlot(options, identity)
}

/** ekid refused the data root to a live owner that still holds it, so retrying cannot succeed. Usually one this app didn't start; an orphan of ours is stopped the same way. */
async function withHeldDataRootCode(
  options: EkidSlotOptions,
  identity: EkidSlotIdentity,
  error: unknown
): Promise<unknown> {
  if (!(error instanceof EkidLaunchReadinessError)) {
    return error
  }
  const owner = heldDataRootOwnerFromEkidLog(error.message)
  if (!owner) {
    return error
  }
  try {
    // ekid.log is append-only, so the refusal may predate this launch; the owner it named must still be live
    // with the same start timestamp so a recycled decimal PID cannot be misattributed.
    const admission = await dataRootOwnerAdmission(options, identity.remoteDir)
    if (admission.decision !== 'defer' || admission.livePid !== owner.pid) {
      return error
    }
    if (owner.startedAt !== null && admission.liveStartedAt !== owner.startedAt) {
      return error
    }
    return new EkidLaunchReadinessError(error.verdict, error.message, admission.code)
  } catch {
    return error
  }
}

/** `justLaunched` only for a slot this run started; otherwise the readiness PID must agree. */
export async function stopEkidSlot(
  options: EkidSlotOptions,
  remoteDir: string,
  justLaunched: boolean,
  expectedPid?: number
): Promise<EkidStopOutcome> {
  return parseEkidStopOutcome(
    await execEkidRemote(
      options,
      stopEkidCommand(
        options.host,
        remoteDir,
        justLaunched
          ? {
              waitSeconds: EKID_SLOT_STOP_WAIT_SECONDS,
              justLaunched: true,
              nodePath: options.nodePath,
              ...(expectedPid !== undefined ? { expectedPid } : {})
            }
          : { waitSeconds: EKID_SLOT_STOP_WAIT_SECONDS, nodePath: options.nodePath }
      )
    )
  )
}

type EkidSlotQuiescence = 'exited' | 'other-slot-serving'

/** Prove candidate exit before replacing state and rule out another running slot, unless it already serves. Missing PID files prove nothing: SSH may drop after nohup but before $! is recorded, so inspect data-root ownership. */
export async function quiesceInterruptedEkidSlot(
  options: EkidSlotOptions,
  /** `null` when nothing was launched, so only `otherSlot` needs ruling out. */
  version: string | null,
  otherSlot: EkidSlotIdentity | null
): Promise<EkidSlotQuiescence> {
  const remoteDir = version === null ? null : ekidSlotDir(options, version)
  const stopped =
    remoteDir === null ? 'already-exited' : await stopEkidSlot(options, remoteDir, false)
  let exited = stopped === 'stopped' || stopped === 'already-exited'
  if ((stopped === 'unknown' || stopped === 'unconfirmed') && remoteDir !== null) {
    // No verified answer, e.g. the slot died before readiness; liveness decides.
    exited = ekidLivenessProvenExited(await slotLiveness(options, remoteDir))
  }
  if (otherSlot) {
    const other = await slotLiveness(options, otherSlot.remoteDir)
    if (other === 'LIVE' && (exited || stopped === 'no-pid')) {
      // The serving slot holds the instance lock, so a PID-less launch cannot own the state.
      await probeActiveEkidReadiness(
        { ...options, remoteInstallDir: otherSlot.remoteDir },
        expectation(otherSlot)
      )
      return 'other-slot-serving'
    }
    if (!ekidLivenessProvenExited(other)) {
      throw new EkidActiveReadinessError(
        'unverifiable',
        `ekid ${version ?? 'candidate'} (${stopped}) and ${otherSlot.version} (${other}) cannot both be ` +
          'ruled out as owners of the shared state; it was not replaced.'
      )
    }
  }
  if (!exited && stopped === 'no-pid' && remoteDir !== null) {
    exited = (await dataRootOwnerAdmission(options, remoteDir)).decision === 'proceed'
  }
  if (!exited) {
    throw new EkidActiveReadinessError(
      'unverifiable',
      `ekid ${version ?? 'candidate'} could not be confirmed stopped (${stopped}); replacing its state would be unsafe.`
    )
  }
  return 'exited'
}

export async function dataRootOwnerAdmission(
  options: EkidSlotOptions,
  remoteDir: string
): Promise<EkidInitialActivationAdmission> {
  return parseInitialEkidActivationAdmission(
    await execEkidRemote(
      options,
      initialEkidActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        remoteDir,
        options.nodePath
      )
    )
  )
}

/** A dead `.ekid-pid` can name an older launcher's shell; the data-root owner records must be clear too. */
export async function slotProvenStopped(
  options: EkidSlotOptions,
  remoteDir: string,
  /** Slots whose runtime may read the owner records when this slot's own runtime is what broke. */
  fallbackRuntimeDirs: readonly string[] = []
): Promise<boolean> {
  if (!ekidLivenessProvenExited(await slotLiveness(options, remoteDir))) {
    return false
  }
  for (const dir of [remoteDir, ...fallbackRuntimeDirs]) {
    const output = await execEkidRemote(
      options,
      initialEkidActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        dir,
        options.nodePath
      )
    ).catch((error: unknown) => {
      // A runtime that exits non-zero answered nothing; a dropped SSH command proves nothing either way.
      if (isUnconfirmedSshCommandTermination(error)) {
        throw error
      }
      return ''
    })
    // Any runtime reads the same owner records; only a silent one (it could not start) tries the next.
    if (/^(CLEAR|LIVE |UNVERIFIABLE )/mu.test(output)) {
      return parseInitialEkidActivationAdmission(output).decision === 'proceed'
    }
  }
  return false
}

export async function slotLiveness(
  options: EkidSlotOptions,
  remoteDir: string
): Promise<EkidLiveness> {
  return parseEkidLiveness(
    await execEkidRemote(options, ekidLivenessProbeCommand(options.host, remoteDir))
  )
}
