// Retain journal and fence until one serving slot is proven; release removes both, while only recovery may take retained state over.
import { randomUUID } from 'node:crypto'
import {
  execEkidRemote,
  withoutAbortSignal,
  type EkidRemoteExecTarget
} from '../install/ekid-remote-runtime-control'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { acquireInstallLock, RemoteInstallLockBusyError } from '../install/remote-install-lock'
import {
  orphanInstallLockCommand,
  probeInstallLockExistsCommand
} from '../install/remote-install-lock-commands'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  EKID_FENCE_OWNER_FILENAME,
  posixEkidFenceOwnedTest,
  runWithEkidFence,
  type EkidFence
} from './ekid-activation-fence-scope'
import { ekidRemoteBaseDir, ekidWindowsHomeOpCommand } from '../install/ekid-remote-windows-node'
import { forgetHeldEkidFence, rememberHeldEkidFence } from './ekid-held-fence-tokens'
import { exitedOwnLockProof } from './ekid-exited-own-lock'
import { isWindowsRemoteHost } from '../../ssh/remote-host/ssh-remote-platform'
import {
  ekidActivationFenceLockDir,
  ekidActivationTransactionPath,
  ekidActivationTransactionRoot
} from './ekid-activation-transaction'
import {
  readEkidActivationTransaction,
  writeEkidActivationTransaction
} from './ekid-activation-transaction-store'
import {
  clearEkidActivationFailure,
  noteEkidActivationFailure
} from './ekid-activation-failure-note'

const EKID_ACTIVATION_MAX_READINESS_TIMEOUT_MS = 5 * 60_000

export type EkidActivationLockOptions = EkidRemoteExecTarget & { remoteHome: string }

export type EkidActivationLockControl = {
  /** Retain on throw once a journal describes possibly changed host state. */
  retainOnError(): void
  /** Retain on success too when serving-slot ownership remains unproven. */
  retain(): void
  /** Release even on later throw once the recorded slot is proven restored. */
  recovered(): void
}

/** Bound readiness below the stale-lock window so live waiters do not look abandoned. */
export function resolveEkidActivationReadinessTimeout(
  configured: number | undefined,
  fallback: number
): number {
  const timeout = configured ?? fallback
  if (
    !Number.isSafeInteger(timeout) ||
    timeout <= 0 ||
    timeout > EKID_ACTIVATION_MAX_READINESS_TIMEOUT_MS
  ) {
    throw new Error(
      `ekid readiness timeout must be an integer from 1 to ${EKID_ACTIVATION_MAX_READINESS_TIMEOUT_MS}ms`
    )
  }
  return timeout
}

// Tolerate brief concurrent work without stalling the lifecycle queue for a full stale window.
const EKID_ACTIVATION_FENCE_WAIT_MS = 5_000

/** Report held after a brief wait; token identifies this generation for subsequent recovery proof. */
export async function withEkidActivationLock<T>(
  options: EkidActivationLockOptions,
  run: (control: EkidActivationLockControl) => Promise<T>,
  held: () => T | Promise<T>,
  token: string = randomUUID()
): Promise<T> {
  const lockRoot = ekidActivationTransactionRoot(options.host, options.remoteHome)
  rememberHeldEkidFence(token)
  try {
    await acquireInstallLock(options.conn, lockRoot, options.host, {
      signal: options.signal,
      relayGcClaim: false,
      // Unresolved state ownership cannot become safe through age alone.
      allowStaleTakeover: false,
      waitTimeoutMs: EKID_ACTIVATION_FENCE_WAIT_MS,
      owner: { fileName: EKID_FENCE_OWNER_FILENAME, token }
    })
  } catch (error) {
    if (error instanceof RemoteInstallLockBusyError) {
      forgetHeldEkidFence(token)
      return await held()
    }
    throw error
  }
  const fence = activationFence(options, token)
  let retainOnError = false
  let retain = false
  try {
    const result = await runWithEkidFence(fence, () =>
      run({
        retainOnError: () => {
          retainOnError = true
        },
        retain: () => {
          retain = true
        },
        recovered: () => {
          retainOnError = false
        }
      })
    )
    await (retain ? orphanRetainedFence(options, fence) : releaseActivationFence(options, fence))
    // This run settled; an older failure no longer explains a busy fence.
    clearEkidActivationFailure(options)
    return result
  } catch (error) {
    // A fence this leaves behind reads as busy until it ages; recovery names this cause then.
    noteEkidActivationFailure(options, error)
    // Unconfirmed host work may still mutate state, so do not age its fence.
    if (!isUnconfirmedSshCommandTermination(error)) {
      await (
        retainOnError
          ? orphanRetainedFence(options, fence)
          : // Released: a fence still busy later is another run's, which this failure doesn't explain.
            releaseActivationFence(options, fence).then(() => clearEkidActivationFailure(options))
      ).catch((releaseError: unknown) => {
        console.warn(
          `[ekid] Failed to release activation lock after an error: ${releaseError instanceof Error ? releaseError.message : String(releaseError)}`
        )
      })
    }
    throw error
  }
}

/** Recover stale, previous-boot or proven exited-own fences; a fresh live owner remains busy. */
export async function withStaleEkidActivationRecoveryLock<T>(
  options: EkidActivationLockOptions,
  run: (control: Pick<EkidActivationLockControl, 'retain'>) => Promise<T>
): Promise<T> {
  const lockRoot = ekidActivationTransactionRoot(options.host, options.remoteHome)
  const token = randomUUID()
  rememberHeldEkidFence(token)
  // Takeover replaces the token so the predecessor can neither act nor release.
  await acquireInstallLock(options.conn, lockRoot, options.host, {
    signal: options.signal,
    relayGcClaim: false,
    allowStaleTakeover: true,
    waitTimeoutMs: 0,
    owner: { fileName: EKID_FENCE_OWNER_FILENAME, token },
    exitedOwner: exitedOwnLockProof(options, {
      baseDir: ekidRemoteBaseDir(options.host, options.remoteHome),
      guardsStateMutation: true
    })
  }).catch((error: unknown) => {
    if (error instanceof RemoteInstallLockBusyError) {
      forgetHeldEkidFence(token)
    }
    throw error
  })
  const fence = activationFence(options, token)
  let retain = false
  let result: T
  try {
    result = await runWithEkidFence(fence, async () => {
      await adoptInterruptedJournal(options)
      return run({ retain: () => (retain = true) })
    })
  } catch (error) {
    // Failed recovery retains ownership fencing until one serving slot is proven.
    if (!isUnconfirmedSshCommandTermination(error)) {
      await orphanRetainedFence(options, fence).catch(() => undefined)
    }
    throw error
  }
  await (retain ? orphanRetainedFence(options, fence) : releaseActivationFence(options, fence))
  return result
}

/** Adopt the journal into this generation so release recognizes it as owned. */
async function adoptInterruptedJournal(options: EkidActivationLockOptions): Promise<void> {
  const journal = await readEkidActivationTransaction(options).catch(() => null)
  if (journal) {
    await writeEkidActivationTransaction(options, journal)
  }
}

function activationFence(options: EkidActivationLockOptions, token: string): EkidFence {
  return { lockDir: ekidActivationFenceLockDir(options.host, options.remoteHome), token }
}

/** Age retained, finished work for immediate recovery; token guards prevent aging a successor's fence. */
async function orphanRetainedFence(
  options: EkidActivationLockOptions,
  fence: EkidFence
): Promise<void> {
  try {
    await runWithEkidFence(fence, () =>
      execEkidRemote(
        activationCleanupTarget(options),
        orphanInstallLockCommand(options.host, fence.lockDir)
      )
    )
    forgetHeldEkidFence(fence.token)
  } catch (error) {
    // Failed orphan marking keeps the fence held until its normal stale window expires.
    console.warn(
      `[ekid] Could not mark a retained activation fence as ownerless: ${String(error)}`
    )
  }
}

/** Failed probes throw; unreadable must never mean unfenced. */
export async function ekidActivationFenceExists(
  options: EkidActivationLockOptions
): Promise<boolean> {
  const lockDir = ekidActivationFenceLockDir(options.host, options.remoteHome)
  const answer = (
    await execEkidRemote(options, probeInstallLockExistsCommand(options.host, lockDir))
  ).trim()
  if (answer !== 'LOCKED' && answer !== 'OPEN') {
    throw new Error('The activation fence probe returned no verifiable answer.')
  }
  return answer === 'LOCKED'
}

export function releaseEkidActivationFence(
  options: EkidActivationLockOptions,
  token: string
): Promise<void> {
  return releaseActivationFence(options, activationFence(options, token))
}

/** Remove only this generation: journal first, then rename the owned lock aside before deletion. */
async function releaseActivationFence(
  options: EkidActivationLockOptions,
  fence: EkidFence
): Promise<void> {
  const lockRoot = ekidActivationTransactionRoot(options.host, options.remoteHome)
  const journal = ekidActivationTransactionPath(options.host, options.remoteHome)
  // Cancellation must not prevent releasing a fence already proven unnecessary.
  const target = activationCleanupTarget(options)
  const command = isWindowsRemoteHost(options.host)
    ? ekidWindowsHomeOpCommand(options.host, options.remoteHome, 'fence-release', [
        fence.lockDir,
        journal,
        fence.token
      ])
    : posixReleaseFenceCommand(fence, journal, lockRoot)
  const answer = (await execEkidRemote(target, command)).trim()
  forgetHeldEkidFence(fence.token)
  if (answer.endsWith('SUPERSEDED')) {
    console.warn('[ekid] A newer run had taken this activation fence over; it was left in place.')
  }
}

function activationCleanupTarget(options: EkidActivationLockOptions): EkidActivationLockOptions {
  return { ...withoutAbortSignal(options), conn: options.conn.cleanupTransport ?? options.conn }
}

/** Rename then check ownership, restoring foreign entries so stalled release cannot delete a successor's state. */
export function posixReleaseFenceCommand(
  fence: EkidFence,
  journal: string,
  lockRoot: string
): string {
  const lock = quotePosixShell(fence.lockDir)
  const journalPath = quotePosixShell(journal)
  const stamp = quotePosixShell(journalFenceStamp(fence.token))
  return [
    `${posixEkidFenceOwnedTest(fence)} || { echo SUPERSEDED; exit 0; };`,
    `ja=${journalPath}.release.$$;`,
    `if mv ${journalPath} "$ja" 2>/dev/null; then`,
    `grep -qF ${stamp} "$ja" || mv -n "$ja" ${journalPath} 2>/dev/null; rm -f "$ja"; fi;`,
    `la=${lock}.released.$$;`,
    `if mv ${lock} "$la" 2>/dev/null; then`,
    `if [ "$(cat "$la"/${EKID_FENCE_OWNER_FILENAME} 2>/dev/null)" = ${quotePosixShell(fence.token)} ]; then rm -rf "$la";`,
    `else mv -n "$la" ${lock} 2>/dev/null; fi; fi;`,
    `rmdir ${quotePosixShell(lockRoot)} 2>/dev/null; echo RELEASED`
  ].join(' ')
}

function journalFenceStamp(token: string): string {
  return `"fenceToken": ${JSON.stringify(token)}`
}
