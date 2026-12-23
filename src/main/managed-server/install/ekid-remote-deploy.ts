/** Activate under a durable host fence/journal only after candidate readiness. Recover the incumbent only with safe profile state; retain changed state/snapshot for explicit recovery. */
import { logEkidActivationOutcome } from '../activation/ekid-activation-outcome-log'
import { join } from 'node:path'
import type { EkidHostTransport } from './ekid-host-transport'
import type { EkidUpdateForce } from '../activation/ekid-update-plan'
import { EKID_INSTALL_MODEL } from './remote-install-model'
import { computeRemoteInstallDir, readLocalFullVersion } from './remote-versioned-install'
import { readEkidActivationRecord } from '../activation/ekid-activation-record-store'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import type { EkidActivationVerdict } from '../activation/ekid-activation-gate'
import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { installEkidBundle } from './ekid-remote-install'
import type { InstallLockWait } from './remote-install-lock'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { EKID_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/ekid-distribution/ekid-profile-preflight'
import { materializeEkidArtifact } from '../../ekid/artifact-slots/ekid-artifact-materializer'
import { readEkidBundleTarget } from './ekid-deployment-target'
import { resolveEkidRuntimeTarget } from '../lifecycle/ekid-runtime-target'
import {
  ekidNodeRuntimeInstallOptions,
  type NodeRuntimeDownloadBudget
} from './ekid-node-runtime-install-options'
import {
  ekidActivationFenceExists,
  resolveEkidActivationReadinessTimeout,
  withEkidActivationLock
} from '../activation/ekid-activation-lock'
import { activateInstalledEkid } from '../activation/ekid-installed-activation'
import { ekidActivationFenceRefusal } from '../activation/ekid-activation-fence-hold'

export type EkidDeployOptions = {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  /** An already assembled bundle; otherwise materialize the packaged template for this host. */
  localEkidDir?: string
  /** The bundle's runtime target; read from `localEkidDir` or probed when absent. */
  target?: NodeRuntimeTarget
  /** Where the pinned runtime archive is cached; defaults beside the ekid artifact cache. */
  runtimeCacheRoot?: string
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  /** Caller supplies a protocol-aware census; unanswered host evidence must never become zero live terminals. */
  census: EkidTerminalCensus
  /** Bind census to its incumbent record; a changed locked record makes earlier counts unverifiable. */
  censusRecord?: EkidActivationRecord
  /** WSL only: the record and fence this connect read moments ago; skips the same pre-upload reads. */
  preRead?: { record: EkidActivationRecord; fenceOpen: boolean }
  /** WSL only: a same-version deploy skips its fence; the caller's wake re-checks under its own. */
  sameVersionFencedByCaller?: boolean
  /** Recount under fence just before stopping the same incumbent; uploads may outdate initial counts and failures stay unverifiable. */
  recountCensus: () => Promise<EkidTerminalCensus>
  /** Best-effort reopen when incumbent keeps serving; admission also expires server-side. */
  releaseIncumbentAdmission: () => Promise<void>
  force?: EkidUpdateForce
  /** The EpsilonKit app version activating, recorded so an older client never downgrades the host. */
  appVersion?: string
  /** Reapply version policy under lock because peer activation/stop may land during upload. */
  admitRecord?: (record: EkidActivationRecord, candidateVersion: string) => string | null
  readinessTimeoutMs?: number
  /** WSL only; SSH hosts always re-hash the runtime (see `installEkidBundle`). */
  recordedNodeRuntimeProbe?: boolean
  /** WSL only: bounded Node runtime downloads; SSH keeps the default timing. */
  nodeRuntimeDownload?: NodeRuntimeDownloadBudget
  /** WSL only: the host is a distro on this machine (see `installEkidBundle`). */
  localWslHost?: boolean
  /** Another install holds this version's lock; lets the UI say what the connect waits for. */
  onInstallLockWait?: (wait: InstallLockWait | null) => void
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type EkidDeployResult =
  | { outcome: 'installed-and-activated'; fullVersion: string; verdict: EkidActivationVerdict }
  | { outcome: 'already-active'; fullVersion: string }
  | {
      outcome: 'installed-not-activated'
      fullVersion: string
      code: string
      reason: string
      /** The candidate's own preflight or launch check failed; a deferral never sets this. */
      startCheckFailed?: true
      /** This deploy uploaded the slot rather than finding it already installed. */
      freshlyInstalled?: true
      /** Full force may pass this uncounted-census deferral once the candidate proves no daemon. */
      forceable?: true
      liveTerminals?: number
    }

export async function deployEkid(
  input: EkidDeployOptions,
  retryClearedFence = true
): Promise<EkidDeployResult> {
  const target =
    input.target ??
    (input.localEkidDir
      ? readEkidBundleTarget(input.localEkidDir)
      : await resolveEkidRuntimeTarget(input))
  const runtimeCacheRoot =
    input.runtimeCacheRoot ?? join(getAppEnvironment().getPath('userData'), 'ekid-artifacts')
  const options = {
    ...input,
    target,
    readinessTimeoutMs: resolveEkidActivationReadinessTimeout(
      input.readinessTimeoutMs,
      EKID_STARTUP_READINESS_TIMEOUT_MS
    ),
    ...ekidNodeRuntimeInstallOptions(target, runtimeCacheRoot, input),
    localEkidDir:
      input.localEkidDir ?? (await materializeEkidArtifact(target, { signal: input.signal }))
  }
  const fullVersion = readLocalFullVersion(options.localEkidDir)
  const remoteDir = computeRemoteInstallDir(EKID_INSTALL_MODEL, options.remoteHome, fullVersion)
  const held = async (): Promise<EkidDeployResult> => {
    const { cleared, ...refusal } = await ekidActivationFenceRefusal(options, 'update')
    // Retry one cleared abandoned fence; repeated abandonment must surface to the caller.
    if (cleared && retryClearedFence) {
      return deployEkid(
        {
          ...input,
          preRead: undefined,
          sameVersionFencedByCaller: undefined,
          target,
          localEkidDir: options.localEkidDir
        },
        false
      )
    }
    return { outcome: 'installed-not-activated', fullVersion, ...refusal }
  }
  // Refuse before upload, then re-read both admission inputs under fence.
  const preUploadRecord = options.preRead?.record ?? (await readEkidActivationRecord(options))
  const censusRecord = options.censusRecord ?? preUploadRecord
  // An unanswered probe only skips this shortcut; lock acquisition still arbitrates.
  if (
    !options.preRead?.fenceOpen &&
    (await ekidActivationFenceExists(options).catch(() => false))
  ) {
    return held()
  }

  const installed = await installEkidBundle(options, fullVersion, remoteDir)
  if (options.sameVersionFencedByCaller && preUploadRecord.active === fullVersion) {
    return { outcome: 'already-active', fullVersion }
  }

  const result = await logEkidActivationOutcome(
    `update to ${fullVersion}`,
    () =>
      withEkidActivationLock(
        options,
        (lock) =>
          activateInstalledEkid({ ...options, censusRecord }, fullVersion, remoteDir, lock),
        held
      ),
    ['installed-and-activated', 'already-active']
  )
  return installed === 'uploaded' && result.outcome === 'installed-not-activated'
    ? { ...result, freshlyInstalled: true }
    : result
}
