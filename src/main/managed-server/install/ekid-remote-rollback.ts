// Rollback restores a pre-activation snapshot: older builds may not understand newer state.
// Stop, rescue, restore, then launch; the rescue and fenced journal allow recovery of interrupted steps.
import { logEkidActivationOutcome } from '../activation/ekid-activation-outcome-log'
import type { EkidHostTransport } from './ekid-host-transport'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import type { EkidActivationVerdict } from '../activation/ekid-activation-gate'
import type { EkidDaemonProtocolFacts } from '../activation/ekid-daemon-protocol-crossing'
import { readEkidActivationRecord } from '../activation/ekid-activation-record-store'
import { sameEkidActivationRecord } from '../activation/ekid-activation-transaction'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  resolveEkidActivationReadinessTimeout,
  withEkidActivationLock
} from '../activation/ekid-activation-lock'
import { ekidActivationFenceRefusal } from '../activation/ekid-activation-fence-hold'
import { EKID_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/ekid-distribution/ekid-profile-preflight'
import { rollbackEkidLocked } from '../lifecycle/ekid-rollback-transition'

export type EkidRollbackOptions = {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  record: EkidActivationRecord
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  census: EkidTerminalCensus
  /** Close terminal admission, then recount under the host lock; any failure is unverifiable. */
  recountCensus: (admissionFenceId?: string) => Promise<EkidTerminalCensus>
  /** Reopen admission if rollback leaves the incumbent serving. */
  releaseIncumbentAdmission: (admissionFenceId?: string) => Promise<void>
  /** Expected hash from the client's copy of the rollback target. */
  targetBuildHash: string
  /** Protocol facts from the same target bytes. */
  targetDaemonProtocol: EkidDaemonProtocolFacts
  readinessTimeoutMs?: number
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type EkidRollbackResult =
  | { outcome: 'rolled-back'; target: string; discarded: string[]; verdict: EkidActivationVerdict }
  | { outcome: 'refused'; code: string; reason: string }
  | { outcome: 'failed'; code: string; reason: string }

export async function rollbackEkid(input: EkidRollbackOptions): Promise<EkidRollbackResult> {
  const options = {
    ...input,
    readinessTimeoutMs: resolveEkidActivationReadinessTimeout(
      input.readinessTimeoutMs,
      EKID_STARTUP_READINESS_TIMEOUT_MS
    )
  }
  return logEkidActivationOutcome(
    `rollback to ${options.record.previous ?? 'none'}`,
    () =>
      withEkidActivationLock(
        options,
        async (lock) => {
          if (
            !sameEkidActivationRecord(await readEkidActivationRecord(options), options.record)
          ) {
            return {
              outcome: 'refused',
              code: 'ekid_rollback_record_changed',
              reason:
                'The host activation record changed while this rollback was waiting. Refresh the ' +
                'host state and review the new rollback target before trying again.'
            }
          }
          return rollbackEkidLocked(options, lock)
        },
        async () => {
          const { code, reason } = await ekidActivationFenceRefusal(options, 'rollback')
          return { outcome: 'refused', code, reason }
        }
      ),
    ['rolled-back']
  )
}
