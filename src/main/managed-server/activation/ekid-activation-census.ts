/** Which census an activation may plan on, and when it asks the candidate which daemons are alive. */
import type { EkidDeployOptions } from '../install/ekid-remote-deploy'
import type { EkidActivationRecord } from './ekid-activation-record'
import { planEkidUpdate, type EkidUpdateForce } from './ekid-update-plan'
import {
  isAnsweredEkidTerminalCensus,
  type EkidTerminalCensus,
  UNVERIFIABLE_EKID_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import {
  censusNeedsHostDaemonProtocols,
  CURRENT_EKID_DAEMON_PROTOCOL
} from './ekid-daemon-protocol-crossing'

export type EkidUpdatePlan = ReturnType<typeof planEkidUpdate>

export function countedLockedRecord(
  options: Pick<EkidDeployOptions, 'censusRecord'>,
  record: EkidActivationRecord
): boolean {
  const counted = options.censusRecord
  return (
    !counted || (counted.active === record.active && counted.activatedAt === record.activatedAt)
  )
}

/** A census of another incumbent cannot authorize stopping this one. */
export function censusForLockedRecord(
  options: Pick<EkidDeployOptions, 'censusRecord' | 'census'>,
  record: EkidActivationRecord
): EkidTerminalCensus {
  return countedLockedRecord(options, record) ? options.census : UNVERIFIABLE_EKID_TERMINAL_CENSUS
}

/** Old hosts cannot name mixed generations, nor a dead daemon count sessions; the candidate can. */
export function asksCandidateForLiveDaemons(
  census: EkidTerminalCensus,
  force: EkidUpdateForce | undefined
): boolean {
  // Only full force probes an uncounted census: a failed probe must not mark a deferred host incompatible.
  return (
    censusNeedsHostDaemonProtocols(census) ||
    // A stopped incumbent leaves only daemons to rule out, and only the candidate can (#52171).
    census.incumbentStopped === true ||
    (force === true && census.liveSessions === null && isAnsweredEkidTerminalCensus(census))
  )
}

/** Whether a deferral may still clear once the candidate names the live daemons. */
export function awaitsCandidateDaemonProbe(
  census: EkidTerminalCensus,
  plan: EkidUpdatePlan,
  asksCandidate: boolean
): boolean {
  return (
    asksCandidate &&
    plan.action === 'defer' &&
    (plan.code === 'ekid_update_daemon_protocol_unverifiable' || census.incumbentStopped === true)
  )
}

export function ekidUpdatePlanner(
  record: EkidActivationRecord,
  candidateVersion: string,
  force: EkidUpdateForce | undefined
): (census: EkidTerminalCensus, hostDaemonProtocols?: readonly number[]) => EkidUpdatePlan {
  return (census, hostDaemonProtocols) =>
    planEkidUpdate({
      record,
      candidateVersion,
      census,
      candidateDaemonProtocol: CURRENT_EKID_DAEMON_PROTOCOL,
      ...(hostDaemonProtocols ? { hostDaemonProtocols } : {}),
      ...(force !== undefined ? { force } : {})
    })
}
